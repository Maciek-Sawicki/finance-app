import mongoose from "mongoose";
// Type-only side-effect import: pulls in @types/multer's `declare global
// { namespace Express { namespace Multer { interface File } } }`
// augmentation, which otherwise only loads once something imports the
// multer package itself.
import type {} from "multer";
import { randomUUID } from "node:crypto";
import * as importRepository from "../repositories/import.repository.js";
import * as transactionRepository from "../repositories/transaction.repository.js";
import * as accountRepository from "../repositories/account.repository.js";
import * as categoryRepository from "../repositories/category.repository.js";
import type { Id, MongooseSessionFactory } from "../types/common.js";
import { decodeCsv, isComplete, parseCsv, type ColumnMapping, type ParsedTransaction } from "./importParser.js";
import { createSuggester } from "./categorySuggester.js";
import { toMills } from "../libs/utils/money.js";
import { DAY_MS } from "../libs/utils/dates.js";

type ImportRepository = typeof importRepository;
type TransactionRepository = typeof transactionRepository;
type AccountRepository = typeof accountRepository;
type CategoryRepository = typeof categoryRepository;

const domainError = (message: string, status: number): Error => Object.assign(new Error(message), { status });

// The client sends the columns as JSON in a multipart field.
const readMapping = (raw: unknown): ColumnMapping | undefined => {
  if (raw === undefined) return undefined;
  let data: Record<string, unknown>;
  try {
    data = Object(JSON.parse(String(raw)));
  } catch {
    throw domainError("Invalid column mapping", 400);
  }
  const isColumn = (value: unknown): value is number => Number.isInteger(value) && Number(value) >= 0;
  const column = (value: unknown) => (isColumn(value) ? value : null);
  return {
    date: column(data.date),
    amount: column(data.amount),
    outflow: column(data.outflow),
    inflow: column(data.inflow),
    currency: column(data.currency),
    description: Array.isArray(data.description) ? data.description.filter(isColumn) : [],
    dateOrder: data.dateOrder === "mdy" ? "mdy" : "dmy",
    invert: data.invert === true,
  };
};

// Files people pick by mistake; read as text they'd give a page of noise.
const assertTextFile = (buffer: Buffer) => {
  if (buffer.length === 0) throw domainError("The file is empty.", 400);
  const start = buffer.toString("latin1", 0, 4);
  if (start === "PK\x03\x04" || start === "\xd0\xcf\x11\xe0") throw domainError("This is an Excel file. Save it as CSV first.", 400);
  if (start === "%PDF") throw domainError("This is a PDF. Export the statement from your bank as CSV.", 400);
};

const PREVIEW_ROWS = 100;
const HISTORY_LIMIT = 5000; // transactions the category suggestions learn from

const duplicateKey = (t: { date: Date; type: string; amount: number }) =>
  `${new Date(t.date).toISOString().slice(0, 10)}|${t.type}|${toMills(t.amount)}`;

interface CreateImportInput {
  accountId?: Id;
  file?: Express.Multer.File;
  /** Column mapping as JSON; worked out from the file when left out. */
  mapping?: unknown;
}

export const createImportService = (
  importRepository: ImportRepository,
  transactionRepository: TransactionRepository,
  accountRepository: AccountRepository,
  categoryRepository: CategoryRepository,
  mongooseInstance: MongooseSessionFactory = mongoose
) => {
  // A row is a duplicate when the account already has a transaction on the
  // same day with the same type and amount - whether it came from an earlier
  // import (overlapping statements, the same file twice) or was entered by
  // hand, a transfer or a recurring rule. Matches are counted, not just
  // checked for existence: two identical 12.00 coffees in the file against
  // one already on the account imports exactly one. The description isn't
  // compared, because hand-entered ones never match the bank's wording.
  // shortcut: two imports of the same file running at the same moment can both miss each other's rows, add a unique index on a row fingerprint if that ever matters.
  const splitOffDuplicates = async (userId: Id, accountId: Id, parsed: ParsedTransaction[]) => {
    if (parsed.length === 0) return { fresh: parsed, duplicateRows: [] as number[] };

    const times = parsed.map((t) => t.date.getTime());
    const existing = await transactionRepository.findForDuplicateCheck(
      userId, accountId, new Date(Math.min(...times)), new Date(Math.max(...times) + DAY_MS)
    );
    const available = new Map<string, number>();
    for (const t of existing) available.set(duplicateKey(t), (available.get(duplicateKey(t)) ?? 0) + 1);

    const fresh: ParsedTransaction[] = [];
    const duplicateRows: number[] = [];
    for (const t of parsed) {
      const left = available.get(duplicateKey(t)) ?? 0;
      if (left > 0) {
        available.set(duplicateKey(t), left - 1);
        duplicateRows.push(t.rowNumber);
      } else {
        fresh.push(t);
      }
    }
    return { fresh, duplicateRows };
  };

  const withCategories = async (userId: Id, transactions: ParsedTransaction[]) => {
    if (transactions.length === 0) return [];
    const [categories, history] = await Promise.all([
      categoryRepository.findByUser(userId),
      transactionRepository.findCategorized(userId, HISTORY_LIMIT),
    ]);
    const typeOf = new Map(categories.map((c) => [String(c._id), c.type]));
    const suggest = createSuggester(
      history
        .map((t) => ({ type: t.type, description: t.description ?? "", categoryId: String(t.categoryId) }))
        .filter((t) => typeOf.get(t.categoryId) === t.type) // skips categories deleted or retyped since
    );
    return transactions.map((t) => ({ ...t, categoryId: suggest(t) }));
  };

  // Everything short of writing: what the file holds and what is new in it.
  const read = async (userId: Id, { accountId, file, mapping }: CreateImportInput) => {
    if (!accountId) throw domainError("Missing accountId", 400);
    if (!file) throw domainError("No file uploaded", 400);

    const account = await accountRepository.findById(userId, accountId);
    if (!account) throw domainError("Account not found.", 404);

    assertTextFile(file.buffer);
    const parsed = parseCsv(decodeCsv(file.buffer), account.currency, readMapping(mapping));
    const { fresh, duplicateRows } = await splitOffDuplicates(userId, accountId, parsed.transactions);
    return { accountId, file, ...parsed, fresh: await withCategories(userId, fresh), duplicateRows };
  };

  // Shows what `create` would import from the same input, writing nothing.
  const preview = async (userId: Id, input: CreateImportInput) => {
    const { columns, mapping, rowCount, transactions, errors, fresh, duplicateRows } = await read(userId, input);
    const freshByRow = new Map(fresh.map((t) => [t.rowNumber, t]));
    return {
      columns,
      mapping,
      rowCount,
      newCount: fresh.length,
      categorizedCount: fresh.filter((t) => t.categoryId).length,
      duplicateCount: duplicateRows.length,
      errorCount: errors.length,
      errors: errors.slice(0, PREVIEW_ROWS),
      rows: transactions.slice(0, PREVIEW_ROWS).map((t) => ({ ...(freshByRow.get(t.rowNumber) ?? t), duplicate: !freshByRow.has(t.rowNumber) })),
    };
  };

  const create = async (userId: Id, input: CreateImportInput) => {
    const { accountId, file, mapping, rowCount, errors, fresh: transactions, duplicateRows } = await read(userId, input);
    if (!isComplete(mapping)) throw domainError("Choose which columns hold the date and the amount.", 400);
    const importId = new mongoose.Types.ObjectId();

    const session = await mongooseInstance.startSession();
    try {
      await session.withTransaction(async () => {
        await importRepository.create(
          {
            _id: importId,
            userId,
            accountId,
            fileName: file.originalname,
            importIdToken: randomUUID(),
            status: "completed",
            rowCount,
            importedCount: transactions.length,
            skippedCount: errors.length,
            duplicateCount: duplicateRows.length,
            duplicateRows,
            importErrors: errors,
          },
          { session }
        );

        if (transactions.length > 0) {
          await transactionRepository.createMany(
            // Statement rows are already booked by the bank, so they count
            // toward the balance (settled) straight away.
            transactions.map(({ rowNumber: _rowNumber, ...t }) => ({ ...t, settled: true, userId, accountId, importId })),
            { session }
          );
        }
      });
    } finally {
      await session.endSession();
    }

    return importRepository.findById(userId, importId);
  };

  const listForUser = (userId: Id) => importRepository.findByUser(userId);

  const getTransactions = async (userId: Id, importId: Id) => {
    const importRecord = await importRepository.findById(userId, importId);
    if (!importRecord) throw domainError("Import not found.", 404);
    return transactionRepository.findByImport(userId, importId);
  };

  const updateTransactionCategory = async (userId: Id, transactionId: Id, categoryId: Id | undefined) => {
    if (!categoryId) throw domainError("No categoryId", 400);

    const category = await categoryRepository.findById(userId, categoryId);
    if (!category) throw domainError("Category not found.", 404);

    const updated = await transactionRepository.updateById(userId, transactionId, { categoryId });
    if (!updated) throw domainError("No transactions found", 404);
    return updated;
  };

  const batchUpdateTransactionCategories = async (userId: Id, importId: Id, updates: Array<{ transactionId: Id; categoryId: Id }>) => {
    if (!Array.isArray(updates) || updates.length === 0) throw domainError("No data to update", 400);

    const uniqueCategoryIds = [...new Set(updates.map((u) => u.categoryId.toString()))];
    const categories = await Promise.all(uniqueCategoryIds.map((id) => categoryRepository.findById(userId, id)));
    if (categories.some((category) => !category)) throw domainError("Category not found.", 404);

    return transactionRepository.bulkUpdateCategories(userId, importId, updates);
  };

  const remove = async (userId: Id, importId: Id) => {
    const importRecord = await importRepository.findById(userId, importId);
    if (!importRecord) throw domainError("Import not found.", 404);

    await transactionRepository.deleteByImport(userId, importId);
    await importRepository.deleteById(userId, importId);
  };

  return { preview, create, listForUser, getTransactions, updateTransactionCategory, batchUpdateTransactionCategories, remove };
};

const defaultService = createImportService(importRepository, transactionRepository, accountRepository, categoryRepository);

export const {
  preview,
  create,
  listForUser,
  getTransactions,
  updateTransactionCategory,
  batchUpdateTransactionCategories,
  remove,
} = defaultService;
