import mongoose from "mongoose";
// Type-only side-effect import: pulls in @types/multer's `declare global
// { namespace Express { namespace Multer { interface File } } }`
// augmentation, which otherwise only loads once something imports the
// multer package itself.
import type {} from "multer";
import Papa from "papaparse";
import { randomUUID } from "node:crypto";
import * as importRepository from "../repositories/import.repository.js";
import * as transactionRepository from "../repositories/transaction.repository.js";
import * as accountRepository from "../repositories/account.repository.js";
import * as categoryRepository from "../repositories/category.repository.js";
import type { Id, MongooseSessionFactory } from "../types/common.js";
import { roundMoney, toMills } from "../libs/utils/money.js";
import { DAY_MS } from "../libs/utils/dates.js";

type ImportRepository = typeof importRepository;
type TransactionRepository = typeof transactionRepository;
type AccountRepository = typeof accountRepository;
type CategoryRepository = typeof categoryRepository;

const domainError = (message: string, status: number): Error => Object.assign(new Error(message), { status });

interface ParsedTransaction {
  rowNumber: number;
  date: Date;
  amount: number;
  type: "income" | "expense";
  description: string;
  categoryId: null;
}

interface ParseRowError {
  rowNumber: number;
  message: string;
}

interface ParseCsvResult {
  rowCount: number;
  transactions: ParsedTransaction[];
  errors: ParseRowError[];
}

// Bank exports are often Windows-1250 (Polish banks), not UTF-8. Decoding
// those as UTF-8 turns every "ą"/"ł" into U+FFFD, so a file that isn't valid
// UTF-8 is read as Windows-1250 instead. A UTF-8 BOM is dropped either way.
export const decodeCsv = (buffer: Buffer): string => {
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(buffer);
  } catch {
    return new TextDecoder("windows-1250").decode(buffer);
  }
};

const toUtcDay = (year: number, month: number, day: number): Date | null => {
  const date = new Date(Date.UTC(year, month - 1, day));
  // Date.UTC rolls 31.02 over into March - reject instead of guessing.
  return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day ? date : null;
};

// Explicit formats only, never new Date(string): that reads "01.02.2026"
// US-style as January 2 in the server's local time zone, silently booking a
// 1 February transaction on 1 January. Accepted: ISO "2026-02-01" (a time
// part after it is ignored), "2026/02/01", and day-first "01.02.2026",
// "01-02-2026", "01/02/2026" as Polish banks write them. Result is the
// day at UTC midnight, like dates entered in the app.
export const parseDate = (value: string): Date | null => {
  const ymd = /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})(?:[T ].*)?$/.exec(value);
  if (ymd) return toUtcDay(Number(ymd[1]), Number(ymd[2]), Number(ymd[3]));
  const dmy = /^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})$/.exec(value);
  if (dmy) return toUtcDay(Number(dmy[3]), Number(dmy[2]), Number(dmy[1]));
  return null;
};

// "-1 234,56", "1500", "+75.5". Spaces (incl. non-breaking) are allowed as
// thousands separators, and either "," or "." as the decimal separator.
// Anything else Number() would happily accept ("0x10", "1e3", "1.234,56") is
// rejected rather than imported as a wrong amount.
export const parseAmount = (value: string): number | null => {
  const compact = value.replace(/\s/g, "").replace(/^\u2212/, "-"); // \s includes non-breaking spaces
  if (!/^[+-]?\d+(?:[.,]\d+)?$/.test(compact)) return null;
  return Number(compact.replace(",", "."));
};

// Pure - no I/O - so it's testable without a database. Kept as a named
// export for that reason even though createImportService is the only caller.
// `currency` is the target account's: amounts are rounded to its minor unit.
export const parseCsv = (csvText: string, currency: string): ParseCsvResult => {
  const firstLine = csvText.split(/\r?\n/)[0] ?? "";
  const delimiter = firstLine.includes(";") ? ";" : ",";

  const { data: rows } = Papa.parse<Record<string, string>>(csvText, {
    header: true,
    skipEmptyLines: true,
    delimiter,
    transformHeader: (h: string) => h.trim().replace(/"/g, "").toLowerCase(),
    transform: (value: string) => value?.trim().replace(/"/g, "") || "",
  });

  const transactions: ParsedTransaction[] = [];
  const errors: ParseRowError[] = [];

  rows.forEach((row, index) => {
    if (!row || Object.values(row).every((v) => v === "")) return;

    const dateStr = row["date"] || row["data"];
    const amountStr = row["amount"] || row["kwota"];
    const description = row["description"] || row["opis"] || "";
    const rowNumber = index + 1;

    if (!dateStr || !amountStr) {
      errors.push({ rowNumber, message: "Missing date or amount" });
      return;
    }

    const date = parseDate(dateStr);
    const amountNum = parseAmount(amountStr);

    if (!date || amountNum === null) {
      errors.push({ rowNumber, message: "Invalid date or amount format" });
      return;
    }
    const amount = roundMoney(Math.abs(amountNum), currency);
    if (amount === 0) {
      errors.push({ rowNumber, message: "Amount is zero" });
      return;
    }

    transactions.push({
      rowNumber,
      date,
      amount,
      type: amountNum < 0 ? "expense" : "income",
      description,
      categoryId: null,
    });
  });

  return { rowCount: rows.length, transactions, errors };
};

const duplicateKey = (t: { date: Date; type: string; amount: number }) =>
  `${new Date(t.date).toISOString().slice(0, 10)}|${t.type}|${toMills(t.amount)}`;

interface CreateImportInput {
  accountId?: Id;
  file?: Express.Multer.File;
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

  const create = async (userId: Id, { accountId, file }: CreateImportInput) => {
    if (!accountId) throw domainError("Missing accountId", 400);
    if (!file) throw domainError("No file uploaded", 400);

    const account = await accountRepository.findById(userId, accountId);
    if (!account) throw domainError("Account not found.", 404);

    const { rowCount, transactions: parsed, errors } = parseCsv(decodeCsv(file.buffer), account.currency);
    const { fresh: transactions, duplicateRows } = await splitOffDuplicates(userId, accountId, parsed);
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

  return { create, listForUser, getTransactions, updateTransactionCategory, batchUpdateTransactionCategories, remove };
};

const defaultService = createImportService(importRepository, transactionRepository, accountRepository, categoryRepository);

export const {
  create,
  listForUser,
  getTransactions,
  updateTransactionCategory,
  batchUpdateTransactionCategories,
  remove,
} = defaultService;
