import mongoose from "mongoose";
import Budget, { type BudgetAttrs } from "../models/budget.model.js";
import type { CategoryAttrs } from "../models/category.model.js";
import { softDeleteUpdate } from "../models/plugins/softDelete.plugin.js";
import type { Id, SessionOption } from "../types/common.js";

const CATEGORY_FIELDS = "name icon color type";

type PopulatedCategory = Pick<CategoryAttrs, "name" | "icon" | "color" | "type"> & { _id: mongoose.Types.ObjectId };
type BudgetPopulate = { categoryId: PopulatedCategory };

export const findByUser = (userId: Id, filter: mongoose.QueryFilter<BudgetAttrs> = {}) =>
  Budget.find({ userId, ...filter }).sort({ startDate: -1 }).populate<BudgetPopulate>("categoryId", CATEGORY_FIELDS).lean();

export const findByCategory = (userId: Id, categoryId: Id) =>
  Budget.find({ userId, categoryId }).sort({ startDate: -1 }).populate<BudgetPopulate>("categoryId", CATEGORY_FIELDS).lean();

export const findById = (userId: Id, budgetId: Id) =>
  Budget.findOne({ _id: budgetId, userId }).populate<BudgetPopulate>("categoryId", CATEGORY_FIELDS).lean();

export const create = async (data: mongoose.AnyKeys<BudgetAttrs>, { session }: SessionOption = {}) => {
  const [doc] = await Budget.create([data], { session, ordered: true });
  return doc!.toObject();
};

export const updateById = (userId: Id, budgetId: Id, updateData: mongoose.UpdateQuery<BudgetAttrs>) =>
  Budget.findOneAndUpdate({ _id: budgetId, userId }, { $set: updateData }, { returnDocument: "after", runValidators: true }).lean();

export const deleteById = (userId: Id, budgetId: Id) =>
  Budget.findOneAndUpdate({ _id: budgetId, userId }, softDeleteUpdate(), { returnDocument: "after" }).lean();

// Recurring periods that ended on or before `endedBy` and have no successor
// yet. Not user-scoped: the rollover job processes every user's budgets.
export const findDueForRollover = (endedBy: Date) =>
  Budget.find({ type: "recurring", rolledOver: false, endDate: { $lte: endedBy } }).lean();

// Compare-and-swap: only one caller can mark a period as rolled over, so only
// one successor is ever created. Returns whether this call won.
export const markRolledOver = async (budgetId: Id, { session }: SessionOption = {}) => {
  const result = await Budget.updateOne({ _id: budgetId, type: "recurring", rolledOver: false }, { $set: { rolledOver: true } }, { session });
  return result.modifiedCount === 1;
};
