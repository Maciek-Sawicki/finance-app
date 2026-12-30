import mongoose from "mongoose";
import Transaction, { type TransactionAttrs } from "../models/transaction.model.js";
import { softDeleteUpdate } from "../models/plugins/softDelete.plugin.js";
import type { Id, SessionOption } from "../types/common.js";

// Every sum below adds integer mills, not amounts (see libs/utils/money.ts):
// stored amounts have at most 3 decimals, so amount * 1000 rounds back to an exact
// integer, and adding integers never drifts. Results are returned in mills
// (the *Mills fields) for services to add up further and convert with
// fromMills() at the very end.
const AMOUNT_MILLS = { $round: [{ $multiply: ["$amount", 1000] }, 0] };

interface BalanceSums {
  incomeSettledMills: number;
  expenseSettledMills: number;
  incomeAllMills: number;
  expenseAllMills: number;
}

// Shared by both aggregations below so "how we define settled/all sums"
// stays in one place instead of being retyped per pipeline.
const BALANCE_SUMS = {
  incomeSettledMills: { $sum: { $cond: [{ $and: [{ $eq: ["$type", "income"] }, { $eq: ["$settled", true] }] }, AMOUNT_MILLS, 0] } },
  expenseSettledMills: { $sum: { $cond: [{ $and: [{ $eq: ["$type", "expense"] }, { $eq: ["$settled", true] }] }, AMOUNT_MILLS, 0] } },
  incomeAllMills: { $sum: { $cond: [{ $eq: ["$type", "income"] }, AMOUNT_MILLS, 0] } },
  expenseAllMills: { $sum: { $cond: [{ $eq: ["$type", "expense"] }, AMOUNT_MILLS, 0] } },
};

export const aggregateAccountBalance = async (userId: Id, accountId: Id) => {
  const [result] = await Transaction.aggregate<{ _id: null } & BalanceSums>([
    { $match: { userId, accountId } },
    { $group: { _id: null, ...BALANCE_SUMS } },
  ]);
  return result || null;
};

// One aggregation for every account of a user, grouped by accountId, instead
// of one aggregation per account (previously N queries for N accounts).
export const aggregateBalancesByAccount = async (userId: Id) => {
  const results = await Transaction.aggregate<{ _id: mongoose.Types.ObjectId } & BalanceSums>([
    { $match: { userId } },
    { $group: { _id: "$accountId", ...BALANCE_SUMS } },
  ]);
  return new Map(results.map((r) => [r._id.toString(), r]));
};

export const deleteByAccount = (userId: Id, accountId: Id) =>
  Transaction.updateMany({ userId, accountId }, softDeleteUpdate());

export const clearCategory = (userId: Id, categoryId: Id, { session }: SessionOption = {}) =>
  Transaction.updateMany({ userId, categoryId }, { $set: { categoryId: null } }, { session });

// Both legs of a transfer - they're only ever removed together.
export const deleteByTransfer = (userId: Id, transferId: Id, { session }: SessionOption = {}) =>
  Transaction.updateMany({ userId, transferId }, softDeleteUpdate(), { session });

// Settled expense total for a category within a date range, grouped by
// account currency - a category's transactions are normally all in one
// currency, but this stays correct for the multi-account case without a
// currency-conversion call per transaction.
// The range is [startDate, endExclusive): pass the day after a budget's last
// day so transactions with a time of day on that last day still count.
export const aggregateCategorySpendByCurrency = (userId: Id, categoryId: Id, startDate: Date, endExclusive: Date) =>
  Transaction.aggregate<{ _id: string | null; totalMills: number }>([
    {
      $match: {
        userId,
        categoryId,
        type: "expense",
        settled: true,
        transferId: null,
        date: { $gte: startDate, $lt: endExclusive },
      },
    },
    { $lookup: { from: "accounts", localField: "accountId", foreignField: "_id", as: "account" } },
    { $unwind: { path: "$account", preserveNullAndEmptyArrays: true } },
    { $group: { _id: "$account.currency", totalMills: { $sum: AMOUNT_MILLS } } },
  ]);

// Settled, non-excluded totals grouped by month/type/currency for the
// dashboard summary - one aggregation instead of loading every transaction
// into Node and converting currency per row. Transfer legs are money moving
// between the user's own accounts, not income/expense, so they're left out
// here and in the other statistics below (they still count toward balances).
export const aggregateMonthlySummary = (userId: Id) =>
  Transaction.aggregate<{ _id: { month: string; type: string; currency: string | null }; totalMills: number }>([
    { $match: { userId, exclude: { $ne: true }, settled: true, transferId: null } },
    { $lookup: { from: "accounts", localField: "accountId", foreignField: "_id", as: "account" } },
    { $unwind: { path: "$account", preserveNullAndEmptyArrays: true } },
    {
      $group: {
        _id: { month: { $dateToString: { format: "%Y-%m", date: "$date" } }, type: "$type", currency: "$account.currency" },
        totalMills: { $sum: AMOUNT_MILLS },
      },
    },
  ]);

export interface CategoryPeriodTotalRow {
  _id: { period: string; categoryId: mongoose.Types.ObjectId | null; currency: string | null };
  categoryName: string | null;
  icon: string | null;
  color: string | null;
  totalMills: number;
}

// Shared by the monthly/yearly top-categories breakdown - only the
// $dateToString format ("%Y-%m" vs "%Y") differs between the two, so one
// pipeline serves both instead of keeping two ~30-line copies in sync.
export const aggregateCategoryTotalsByPeriod = (userId: Id, type: string, dateFormat: "%Y-%m" | "%Y") =>
  Transaction.aggregate<CategoryPeriodTotalRow>([
    { $match: { userId, type, exclude: { $ne: true }, settled: true, transferId: null } },
    { $lookup: { from: "categories", localField: "categoryId", foreignField: "_id", as: "category" } },
    { $unwind: { path: "$category", preserveNullAndEmptyArrays: true } },
    { $match: { $or: [{ "category.type": { $ne: "transfer" } }, { category: null }] } },
    { $lookup: { from: "accounts", localField: "accountId", foreignField: "_id", as: "account" } },
    { $unwind: { path: "$account", preserveNullAndEmptyArrays: true } },
    {
      $group: {
        _id: { period: { $dateToString: { format: dateFormat, date: "$date" } }, categoryId: "$category._id", currency: "$account.currency" },
        categoryName: { $first: "$category.name" },
        icon: { $first: "$category.icon" },
        color: { $first: "$category.color" },
        totalMills: { $sum: AMOUNT_MILLS },
      },
    },
  ]);

export const create = async (data: mongoose.AnyKeys<TransactionAttrs>, { session }: SessionOption = {}) => {
  const [doc] = await Transaction.create([data], { session, ordered: true });
  return doc;
};

// For multi-document writes (e.g. a transfer's two legs) that must land in
// the same session/transaction as sibling writes. Mongoose requires
// `ordered: true` explicitly when create() is called with both a session
// and more than one document.
export const createMany = (docs: mongoose.AnyKeys<TransactionAttrs>[], { session }: SessionOption = {}) =>
  Transaction.create(docs, { session, ordered: true });

export const findById = (userId: Id, transactionId: Id) =>
  Transaction.findOne({ _id: transactionId, userId }).populate("categoryId accountId");

export const updateById = (userId: Id, transactionId: Id, updateData: mongoose.UpdateQuery<TransactionAttrs>) =>
  Transaction.findOneAndUpdate({ _id: transactionId, userId }, updateData, { returnDocument: "after" });

export const deleteById = (userId: Id, transactionId: Id) =>
  Transaction.findOneAndUpdate({ _id: transactionId, userId }, softDeleteUpdate(), { returnDocument: "after" });

// Aggregation-pipeline update: flips the flag atomically server-side instead
// of a read-then-save round trip.
export const toggleSettledById = (userId: Id, transactionId: Id) =>
  Transaction.findOneAndUpdate(
    { _id: transactionId, userId },
    [{ $set: { settled: { $not: "$settled" } } }],
    { returnDocument: "after", updatePipeline: true } // Mongoose 9 requires opting in to pipeline updates
  );

export const findPaginated = (userId: Id, filter: mongoose.QueryFilter<TransactionAttrs>, { skip, limit }: { skip: number; limit: number }) =>
  Transaction.find({ userId, ...filter })
    // _id breaks ties: without it rows of the same day can repeat or go missing between pages.
    .sort({ date: -1, createdAt: -1, _id: -1 })
    .skip(skip)
    .limit(limit)
    .populate("categoryId accountId");

export const count = (userId: Id, filter: mongoose.QueryFilter<TransactionAttrs>) =>
  Transaction.countDocuments({ userId, ...filter });

export const findRecent = (userId: Id, limit: number) =>
  Transaction.find({ userId }).sort({ date: -1, createdAt: -1 }).limit(limit).populate("categoryId accountId");

export const findByImport = (userId: Id, importId: Id) =>
  Transaction.find({ userId, importId }).sort({ date: -1 });

// Just the fields duplicate detection compares, for one account and day range.
export const findForDuplicateCheck = (userId: Id, accountId: Id, from: Date, to: Date) =>
  Transaction.find({ userId, accountId, date: { $gte: from, $lt: to } }).select("date type amount").lean();

// What category suggestions learn from, newest first. Transfers are left out:
// their category is the app's own.
export const findCategorized = (userId: Id, limit: number) =>
  Transaction.find({ userId, transferId: null, categoryId: { $ne: null }, description: { $nin: [null, ""] } })
    .sort({ date: -1 })
    .limit(limit)
    .select("type description categoryId")
    .lean();

export const deleteByImport = (userId: Id, importId: Id) =>
  Transaction.updateMany({ userId, importId }, softDeleteUpdate());

export const bulkUpdateCategories = (userId: Id, importId: Id, updates: Array<{ transactionId: Id; categoryId: Id }>) => {
  const bulkOps = updates.map((u) => ({
    updateOne: {
      filter: { _id: u.transactionId, importId, userId },
      update: { $set: { categoryId: u.categoryId } },
    },
  }));
  return Transaction.bulkWrite(bulkOps);
};
