# Backend Architecture

## Layers

```
routes/       Express routers - wires paths + middleware (auth, rate limits) to controllers
controllers/  HTTP layer - parse req, validate input shape, call a service, shape the response
services/     Business logic - validation rules, orchestration, transactions
repositories/ Data access - the only layer that talks to Mongoose models directly
models/       Mongoose schemas
```

Controllers don't talk to Mongoose models directly (the one deliberate exception is `auth.controller.ts`'s direct `User` lookups — there's no `user.repository.ts`, since user data isn't accessed anywhere else in the app the way accounts/categories/etc. are). Every other resource — accounts, transactions, categories, budgets, imports, recurring transactions, settings, category-breakdown — goes through a repository.

Services that need dependencies (another repository, the currency-conversion service, a Mongoose session factory) take them as constructor parameters (`createXService(repo, ...)`) and export a default-wired singleton alongside the factory. Tests construct their own instance with fakes instead of mocking Mongoose — see any `*.service.test.ts`.

## Soft delete

`models/plugins/softDelete.plugin.ts` is applied to every model that supports deletion (Account, Transaction, Budget, Category, Import, RecurringTransaction, Transfer). It adds `isDeleted`/`deletedAt` fields and Mongoose query middleware that automatically excludes deleted documents from `find`/`findOne`/`countDocuments`/`updateMany`/`updateOne`/aggregation pipelines, unless a query explicitly filters on `isDeleted` itself.

This means:
- Repositories' `deleteById`-style methods don't remove documents — they set `isDeleted: true` via `softDeleteUpdate()`.
- Every existing find/list call site got this for free; nothing had to change at each of the ~30 read call sites.
- To check whether a document was soft-deleted (e.g. in a test), query with an explicit `isDeleted: true` filter — that opts out of the auto-exclusion.
- Category's per-user `(name, type)` uniqueness index is a **partial** index (`partialFilterExpression: { isDeleted: false }`) so a deleted category's name/type can be reused.

## Multi-document writes

Sign-up (`auth.service.ts`) and transfers (`transfer.service.ts`) each write multiple related documents (User + default Categories + Settings; a Transfer + two linked Transactions) inside a single Mongo session/transaction (`session.withTransaction(...)`), so a failure partway through rolls everything back instead of leaving a partial record behind. Deleting a transfer (`DELETE /transactions/:id` on either leg) soft-deletes the Transfer and both legs in one transaction the same way. This requires MongoDB running as a replica set (or Atlas, which always is one) — a plain standalone `mongod` can't run multi-document transactions.

## Money

Amounts are plain numbers in major units (`12.34`) in MongoDB and in the API, but the arithmetic never adds those numbers directly. Floating-point sums drift (`0.1 + 0.2 = 0.30000000000000004`), and `toFixed` rounds some halves the wrong way (`(1.005).toFixed(2)` is `"1.00"`). The invariant, implemented in `libs/utils/money.ts`:

1. **Stored amounts are rounded to their currency's minor unit.** Every write path (transactions, CSV import, transfers, recurring rules, budgets, starting balances) passes amounts through `roundMoney(amount, currency)`, with the currency of the account (or budget) the amount belongs to. Decimal halves round away from zero (1.005 → 1.01). The number of decimals comes from the runtime's CLDR data via `Intl.NumberFormat` (`currencyDigits()`): JPY 0, USD/PLN 2, KWD/BHD 3. It is capped at 3, so the rare 4-decimal units (CLF) round to 3, and an unknown code falls back to 2. An amount that rounds to zero (0.4 JPY) is rejected like a zero amount.
2. **Totals are sums of integer mills.** A mill is a thousandth of a major unit, the same for every currency. Any stored amount has at most 3 decimals, so it is a whole number of mills, and aggregations don't need to know the currency: they sum `round(amount * 1000)` (`AMOUNT_MILLS` in `transaction.repository.ts`) and return `*Mills` fields. Services keep adding mills and call `fromMills()` once at the end. Integers are exact in a JS number up to 2^53 (about 9 trillion major units), so an account balance is exactly `startingBalance + income − expense`, however many transactions there are.
3. **Currency conversion is the only rounding step.** Converting creates fractions of a minor unit, so `convertCurrency()` rounds each converted item (an account balance, a month's per-currency total, a category's per-currency total) to the target currency's minor unit, and the totals add those as mills. A converted total therefore always equals the sum of its displayed parts.

Changing an account's currency doesn't re-round its existing transactions.

The client adds displayed money values the same way (`client/src/lib/money.ts`), but still assumes 2 decimals for every currency. That is left for the client rebuild. Percentages are the only values still rounded with `toFixed`.

## Transfers

A transfer is a `Transfer` record plus two legs: an expense on the source account and an income on the destination, both carrying `transferId` and the per-user "Transfer" category. That category has its own `transfer` type, so it never shows up as an expense category (pickers, budgets, recurring rules), and manual transactions can't use it. The legs are never changed one at a time. Balance-affecting edits (`amount`, `accountId`, `type`, `categoryId`, `date`, `settled`) and the settled toggle are rejected on a leg, and deleting either leg deletes the whole transfer. Legs count toward account balances, but statistics (monthly summary, category breakdown, budget spending) filter them out by `transferId: null`, because moving money between your own accounts is neither income nor expense. Filtering on the link rather than on the "Transfer" category's type means existing data needs no migration.

Deleting an account soft-deletes only that account's own legs. The other account keeps its leg, because that money really did arrive in (or leave) the account that still exists.

## Cron jobs

`cron/fetchRatesJob.ts` (exchange rates, every 6h, plus a fetch at startup when the stored rates are missing or stale), `cron/recurringTransactionsJob.ts` (due recurring transactions, every 10 min) and `cron/budgetRolloverJob.ts` (hourly) are all registered through `cron/scheduleJob.ts`. It runs each job under `cron/withLock.ts`, a Mongo-native distributed lock (`CronLock` collection, TTL-based), so running multiple server instances doesn't create duplicate recurring transactions or hammer the external rates API: only one instance's tick actually executes per interval; the rest see the lock is held and skip. The lock is never released, so its TTL has to be shorter than the job's interval, or the next tick can find it still held by a few milliseconds and skip.

`scheduleJob` also catches up missed ticks. node-cron 4 drops a tick whose timer fired late (an event-loop stall, a laptop or VM waking from sleep) and only emits `execution:missed`; `scheduleJob` runs the job right away instead. node-cron can't detect a miss on the very first tick after startup, so that one is still skipped. Every job processes everything that is due, so the next tick catches up anyway.

`cron/budgetRolloverJob.ts` (hourly, same lock) calls `budget.service.ts`'s `rollOverDue()`, which creates the next period of every recurring budget whose last day is over. It uses the same per-step Mongo transaction plus compare-and-swap pattern (`markRolledOver`) described below.

`recurringTransactionsJob` itself is a thin wrapper around `recurringTransaction.service.ts`'s `processDue()`, which goes through repositories like the rest of the app. The date math lives in `services/recurringSchedule.ts` as pure functions. Month-based steps target the rule's `anchorDay` (set by the service from `nextDueDate`), so clamping to a short month doesn't permanently shift the schedule. Rules saved before `anchorDay` existed fall back to stepping from the current date. Each due occurrence is booked in its own Mongo transaction that writes the Transaction only if it wins a compare-and-swap on the rule's `nextDueDate` (`advanceNextDueDate`). The lock is therefore an optimisation, not what guarantees correctness: overlapping runs, an expired lock or a crash mid-run can't duplicate or lose an occurrence.

## Auth

Sessions are a JWT in an `httpOnly` cookie, set on sign up/sign in and cleared on sign out (`libs/utils/generateToken.ts`, `POST /auth/signout`). `middleware/authenticate.ts` reads `req.cookies.token` first, falling back to `Authorization: Bearer <token>` if present (kept server-side for compatibility, but the client only ever uses the cookie). The response body from sign up/sign in never contains the raw token — see [`docs/auth.md`](./auth.md).

## Ownership checks

Any request body field that references another of the user's resources (`accountId`, `categoryId` on transactions, recurring transactions, imports, budgets, budget history) is checked against the caller's `userId` via the owning repository's `findById` before being written or trusted — never taken as given from the client. This is what stands between "any authenticated user" and "any authenticated user's own data."

## Rate limiting

`middleware/rateLimiters.ts` — named limiters per use case (`signInLimiter`, `signUpLimiter`, `reportLimiter` for aggregation-heavy endpoints, `importLimiter`, `publicRatesLimiter`). Keyed by client IP via `express-rate-limit`, which requires `app.set('trust proxy', 1)` (set in `app.ts`) to read the real IP from `X-Forwarded-For` behind the nginx reverse proxy — without it every rate limit would apply to all traffic combined instead of per client.

## Error handling

Every service that can fail with a client-facing reason throws `Object.assign(new Error(message), { status })` (a "domain error" — no shared exception class, just the convention). `middleware/errorHandler.ts` is the single place that turns any thrown/rejected error into an HTTP response: domain errors map straight to their `status`; Mongoose `ValidationError`/`CastError`/duplicate-key (11000) map to 400/400/409; Multer errors (e.g. file too large) map to 400; anything else is a 500. Every async controller is wrapped in `middleware/asyncHandler.ts` so a rejected promise reaches `errorHandler` instead of crashing the process.

## Environment

`app.ts` validates `JWT_SECRET` and `CLIENT_URL` are set immediately after loading `.env` and exits with a clear message if not, rather than booting "successfully" and failing confusingly on the first request that needs them. `db/connectMongoDB.ts` does the same for `MONGO_URI`.
