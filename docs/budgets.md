# Budgets 🔒

Base path: `/api/budgets`

See [Authentication](./auth.md) for what 🔒 requires.

A budget limits spending in one expense category over a period of calendar days (`startDate` to `endDate`, both inclusive; a transaction late on the last day still counts).

- **`fixed`**: a single period with the dates you give.
- **`recurring`**: one budget document per period. `endDate` is derived from `startDate` and `recurrencePeriod` (monthly periods started on the 1st run to the end of the month; ones started on the 31st stay anchored to the 31st, clamped in short months). When a period's last day is over, an hourly job (`budgetRolloverJob`) creates the next period with the same settings, so past periods remain as history. Periods missed while the server was down are created too. Deleting the current period ends the series, and so does deleting its category.
- **`carryOver`** (recurring only): unspent money from a period is added to the next period's limit, recorded as `carriedOver` in the budget's currency. Overspending is not carried (never negative).
- **`status`** is derived from the dates on every read: `active` through the last day, `completed` from the day after. It isn't stored or accepted as input.

---

## POST /

**Body**
```json
{
  "categoryId": "<id>",
  "amount": 500.00,
  "currency": "USD",
  "startDate": "2026-06-01",
  "endDate": "2026-06-30",
  "type": "recurring",
  "recurrencePeriod": "monthly"
}
```

- `categoryId`, `amount` (> 0), `currency`, `startDate` are required, plus `endDate` for a fixed budget (ignored for recurring ones, where it's derived).
- `categoryId` must belong to the caller and be an **expense** category, or the request is rejected (`404` if not owned, `400` if not an expense category).
- `type`: `"fixed"` (default) or `"recurring"`.
- `recurrencePeriod`: `"weekly"`, `"monthly"`, `"quarterly"`, `"yearly"`. Required for recurring budgets, rejected (`400`) on fixed ones.
- `carryOver`: boolean, recurring only (`400` on a fixed budget).
- A fixed budget's `endDate` must not be before its `startDate` (`400`).

**Response `201`** — the created budget document.

---

## GET /

Get all budgets with live spending progress.

**Query params**
| Param | Required | Description |
|-------|----------|-------------|
| `targetCurrency` | ✅ | Currency to convert amounts/spend into |
| `status` | | Filter: `active` \| `completed` |
| `type` | | Filter: `fixed` \| `recurring` |

**Response `200`**: an array of budgets, each including:
```json
{
  "status": "active",
  "limit": 650.00,
  "carriedOver": 150.00,
  "spent": 234.50,
  "progress": 36.08,
  "convertedAmount": 650.00,
  "originalAmount": 650.00,
  "originalCurrency": "USD",
  "targetCurrency": "USD",
  ...
}
```
`limit` = `amount` + `carriedOver`, in the budget's currency. `convertedAmount` is that limit in `targetCurrency`. `spent` and `progress` are measured against it.

---

## GET /by-status/:status

Filter budgets by status. `status` (path param) must be `active` or `completed`, otherwise `400`.

**Query params** — `targetCurrency` (required)

---

## GET /:id

Get a single budget with progress. **Query params** — `targetCurrency` (required). `404` if not found/not owned.

---

## GET /history/:id

All budgets (every period of every series) for a category, newest first (`:id` is a `categoryId`, not a budget id), each with progress and the derived `status`.

**Query params** — `targetCurrency` (required)

---

## PUT /:id

Update a budget (one period). `categoryId` is not updatable. Any subset of: `amount`, `currency`, `startDate`, `endDate`, `type`, `recurrencePeriod`, `carryOver`. The merged result is validated like a new budget. A recurring budget's `endDate` follows a changed `startDate`/`recurrencePeriod`, and switching to `fixed` drops the period and carry-over. Changes apply to this period and to periods created after it, not to periods that already exist.

---

## DELETE /:id

Soft-deletes the budget (hidden from every read, not physically removed).

**Response `200`** — `{ "message": "Budget deleted successfully." }`
