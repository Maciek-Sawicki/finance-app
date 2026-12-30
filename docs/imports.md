# Imports 🔒

Base path: `/api/imports`

See [Authentication](./auth.md) for what 🔒 requires.

Imports allow uploading a CSV file to bulk-create transactions for an account.

---

## POST /

Rate limited: 10 requests / min. Upload a CSV file to create an import.

**Content-Type:** `multipart/form-data`

**Form fields**
| Field | Required | Description |
|-------|----------|-------------|
| `file` | ✅ | CSV file, max **5 MB** |
| `accountId` | ✅ | Target account ID — must belong to the caller |
| `mapping` | | Which column holds what, see below |

**Response `400`** — `{ "message": "File is too large." }` if the file exceeds 5 MB.
**Response `404`** — `{ "message": "Account not found." }` if `accountId` doesn't belong to the caller.

**Response `400`** — also for an empty, Excel or PDF file, an invalid `mapping`, or when no date or amount column is known.

**CSV format**: the layout is worked out from the file (`services/importParser.ts`), so statements from different banks need no preparation:

- **Encoding**: UTF-8, UTF-16 with a BOM, otherwise Windows-1250, which many Polish banks export in.
- **Delimiter and header**: `;`, `,`, tab or `|`. The header is the first of the top 100 rows that names both a date and an amount, so lines a bank puts above the table are skipped. Without such a row, the columns are guessed from their contents.
- **Columns**: recognized by Polish and English names (`Data operacji`, `Kwota`, `Amount`…). Money is in one signed column, or split into money out and money in (`Obciążenia`/`Uznania`, `Debit`/`Credit`). Several description columns are joined with ` · `.
- **Dates**: year-first, or year-last with `.`, `-` or `/`; a time after the date is ignored. Year-last dates are day-first unless a date in the file can only be month-first. Stored as that day at UTC midnight. Impossible dates (`31.02.2026`) are rejected.
- **Amounts**: `-1 234,56`, `1.234,56`, `1,234.56`, `1'234.50`, `12,50-`, `(12.50)`, with or without a currency. `1,234` alone is ambiguous: the other amounts in the file decide, and if none does it means thousands, except in a currency with 3 decimals. Rounded to the account currency's minor unit, half away from zero. An amount that is zero or rounds to it is rejected.
- **Currency**: a row whose currency column or amount names another currency than the account's is rejected, never imported 1:1.

**`mapping`** (JSON) replaces the detected columns. Columns are indexes from 0, or `null`:

```json
{ "date": 0, "amount": 3, "outflow": null, "inflow": null, "description": [1, 2], "currency": null, "dateOrder": "dmy", "invert": false }
```

`invert` is for statements that write spending as positive amounts.

Rows with a missing/invalid date or amount are skipped and recorded in `importErrors` (`skippedCount`), not fatal to the whole import. Row numbers count data rows, starting at 1 for the first row after the header.

**Duplicates**: a row is skipped when the account already has a transaction on the same day with the same type and amount. That covers an earlier import (the same file twice, overlapping statements) as well as one entered by hand, a transfer, or a recurring rule. Matches are counted, so two identical rows in the file against one existing transaction import exactly one. The description isn't compared, because hand-entered descriptions rarely match the bank's wording. Skipped rows are reported in `duplicateCount` and `duplicateRows` (row numbers). Soft-deleted transactions don't count as existing.

Known limit: two imports into the same account running at the same moment can both miss each other's rows and import them twice, because each checks for duplicates before either has written. That needs a double upload within the same second or two. Delete the second import (`DELETE /:id`) to undo it.

Imported transactions are `settled: true` (bank statement rows are already booked, so they count toward the account balance) and get a category from the user's own history where it is clear (`services/categorySuggester.ts`), otherwise `categoryId: null`. The same description (numbers ignored) takes the category most of its latest 5 transactions have; failing that, the first word that isn't bank filler ("zakup", "blik", "card"…) or spread across categories decides, if it was seen at least 3 times. Income and expenses are kept apart, and only the latest 5000 categorized transactions count.

**Response `201`**: `{ message, import: { _id, fileName, status, rowCount, importedCount, skippedCount, duplicateCount, duplicateRows, importErrors } }`

---

## POST /preview

Same form fields and errors as `POST /`, but writes nothing: shows what importing the file would add. A file whose columns aren't recognized is not an error here, so the caller can choose them.

**Response `200`**: `{ columns: [{ name, sample }], mapping, rowCount, newCount, categorizedCount, duplicateCount, errorCount, errors, rows: [{ rowNumber, date, amount, type, description, categoryId, duplicate }] }`. `mapping` is the one used, ready to change and send back. `errors` and `rows` hold the first 100.

---

## GET /

Get all imports for the user, newest first.

---

## GET /:id/transactions

Get all transactions belonging to an import. `404` if the import doesn't belong to the caller.

---

## PATCH /transactions/:transactionId/category

Assign a category to a single imported transaction.

**Body**
```json
{ "categoryId": "<id>" }
```

`categoryId` must belong to the caller (`404` otherwise).

---

## PATCH /:id/categories

Batch-assign categories to multiple transactions in an import.

**Body**
```json
{
  "updates": [
    { "transactionId": "<id>", "categoryId": "<id>" },
    { "transactionId": "<id>", "categoryId": "<id>" }
  ]
}
```

Every distinct `categoryId` in the batch must belong to the caller, or the whole batch is rejected (`404`).

**Response `200`** — `{ message, modifiedCount }`

---

## DELETE /:id

Soft-deletes the import and its associated transactions (hidden from every read, not physically removed).

**Response `200`** — `{ "message": "Import and associated transactions deleted" }`
