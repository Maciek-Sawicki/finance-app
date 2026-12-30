import mongoose from "mongoose";
import RecurringTransaction, { type RecurringTransactionAttrs } from "../models/recurringTransaction.model.js";
import { softDeleteUpdate } from "../models/plugins/softDelete.plugin.js";
import type { Id, SessionOption } from "../types/common.js";

export const findByUser = (userId: Id) => RecurringTransaction.find({ userId });

export const findById = (userId: Id, id: Id) => RecurringTransaction.findOne({ _id: id, userId });

export const create = (data: mongoose.AnyKeys<RecurringTransactionAttrs>) => new RecurringTransaction(data).save();

// Fetch-then-save (rather than findOneAndUpdate) so the schema's
// pre('validate') hook - which enforces exactly one customInterval field
// when frequency is "custom" - actually runs; findOneAndUpdate skips
// document middleware even with runValidators: true.
export const updateById = async (userId: Id, id: Id, updateData: Partial<RecurringTransactionAttrs>) => {
  const doc = await RecurringTransaction.findOne({ _id: id, userId });
  if (!doc) return null;
  Object.assign(doc, updateData);
  return doc.save();
};

export const deleteById = (userId: Id, id: Id) =>
  RecurringTransaction.findOneAndUpdate({ _id: id, userId }, softDeleteUpdate(), { returnDocument: "after" });

export const toggleActive = async (userId: Id, id: Id) => {
  const doc = await RecurringTransaction.findOne({ _id: id, userId });
  if (!doc) return null;
  doc.isActive = !doc.isActive;
  return doc.save();
};

// Not user-scoped: the cron processes every user's due rules.
export const findDue = (now: Date) => RecurringTransaction.find({ isActive: true, nextDueDate: { $lte: now } });

// Moves nextDueDate forward only if it still holds the value this run read -
// a compare-and-swap, so an occurrence another run already handled is
// skipped instead of booked twice. Returns whether this call won.
export const advanceNextDueDate = async (id: Id, expected: Date, next: Date, { session }: SessionOption = {}) => {
  const result = await RecurringTransaction.updateOne(
    { _id: id, isActive: true, nextDueDate: expected },
    { $set: { nextDueDate: next } },
    { session }
  );
  return result.modifiedCount === 1;
};

export const deactivate = (id: Id) => RecurringTransaction.updateOne({ _id: id }, { $set: { isActive: false } });
