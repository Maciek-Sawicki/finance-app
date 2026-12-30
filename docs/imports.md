# Imports 🔒

Base path: `/api/imports`

See [Authentication](./auth.md) for what 🔒 requires.

Imports allow uploading a CSV file to bulk-create transactions for an account.

---

## POST /

Rate limited: 5 requests / min. Upload a CSV file to create an import.

**Content-Type:** `multipart/form-data`

**Form fields**
| Field | Required | Description |
|-------|----------|-------------|
| `file` | ✅ | CSV file, max **5 MB** |
| `accountId` | ✅ | Target account ID — must belong to the caller |

**Response `400`** — `{ "message": "File is too large." }` if the file exceeds 5 MB.
**Response `404`** — `{ "message": "Account not found." }` if `accountId` doesn't belong to the caller.

**CSV format**: `,` and `;` delimiters are supported (auto-detected from the header row). UTF-8 is expected; a file that isn't valid UTF-8 is read as Windows-1250, the encoding many Polish banks export in. Required columns:

| Column | Aliases | Description |
|--------|---------|-------------|
| `date` | `data` | `YYYY-MM-DD` (a time part after it is ignored), `YYYY/MM/DD`, or day-first `DD.MM.YYYY`, `DD-MM-YYYY`, `DD/MM/YYYY`. Day-first is never read US-style as month-first. Stored as that day at UTC midnight. Impossible dates (`31.02.2026`) are rejected |
| `amount` | `kwota` | Positive = income, negative = expense. `.` or `,` as the decimal separator, spaces allowed as thousands separators (`-1 234,56`). Other forms (`1.234,56`, `1e3`, `0x10`, a currency suffix) and zero are rejected. Rounded to the account currency's minor unit (whole yen for JPY, cents for PLN, 3 places for KWD), half away from zero. A value that rounds to zero is rejected |
| `description` | `opis` | Optional description |

Rows with a missing/invalid date or amount are skipped and recorded in `importErrors` (`skippedCount`), not fatal to the whole import. Row numbers count data rows, starting at 1 for the first row after the header.

**Duplicates**: a row is skipped when the account already has a transaction on the same day with the same type and amount. That covers an earlier import (the same file twice, overlapping statements) as well as one entered by hand, a transfer, or a recurring rule. Matches are counted, so two identical rows in the file against one existing transaction import exactly one. The description isn't compared, because hand-entered descriptions rarely match the bank's wording. Skipped rows are reported in `duplicateCount` and `duplicateRows` (row numbers). Soft-deleted transactions don't count as existing.

Known limit: two imports into the same account running at the same moment can both miss each other's rows and import them twice, because each checks for duplicates before either has written. That needs a double upload within the same second or two. Delete the second import (`DELETE /:id`) to undo it.

Imported transactions are `settled: true` (bank statement rows are already booked, so they count toward the account balance) and have `categoryId: null` until categorized.

**Response `201`**: `{ message, import: { _id, fileName, status, rowCount, importedCount, skippedCount, duplicateCount, duplicateRows, importErrors } }`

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
