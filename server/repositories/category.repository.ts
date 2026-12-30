import mongoose from "mongoose";
import Category, { type CategoryAttrs } from "../models/category.model.js";
import { softDeleteUpdate } from "../models/plugins/softDelete.plugin.js";
import type { Id, SessionOption } from "../types/common.js";

export const findByNameAndType = (userId: Id, name: string, type: CategoryAttrs["type"], { session }: SessionOption = {}) =>
  Category.findOne({ userId, name, type }).session(session ?? null);

export const findById = (userId: Id, categoryId: Id) => Category.findOne({ _id: categoryId, userId }).lean();

export const findByUser = (userId: Id, filter: mongoose.QueryFilter<CategoryAttrs> = {}) =>
  Category.find({ userId, ...filter }).sort({ createdAt: -1 }).lean();

export const create = async (data: mongoose.AnyKeys<CategoryAttrs>, { session }: SessionOption = {}) => {
  const [doc] = await Category.create([data], { session, ordered: true });
  return doc;
};

export const updateById = (userId: Id, categoryId: Id, updateData: mongoose.UpdateQuery<CategoryAttrs>) =>
  Category.findOneAndUpdate({ _id: categoryId, userId }, updateData, { returnDocument: "after" }).lean();

export const deleteById = (userId: Id, categoryId: Id, { session }: SessionOption = {}) =>
  Category.findOneAndUpdate({ _id: categoryId, userId }, softDeleteUpdate(), { returnDocument: "after", session }).lean();
