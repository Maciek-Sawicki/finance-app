import mongoose from "mongoose";
import * as categoryRepository from "../repositories/category.repository.js";
import * as transactionRepository from "../repositories/transaction.repository.js";
import type { Id, MongooseSessionFactory } from "../types/common.js";

type CategoryRepository = typeof categoryRepository;
type TransactionRepository = typeof transactionRepository;

export const createCategoryService = (
  categories: CategoryRepository,
  transactions: TransactionRepository,
  mongooseInstance: MongooseSessionFactory = mongoose
) => {
  // Soft-deletes the category and leaves its transactions uncategorized
  // (categoryId: null), in one Mongo transaction - otherwise they'd keep
  // pointing at a deleted category that some reads hide and others (the
  // category breakdown's $lookup) still show under its old name.
  // Recurring rules and recurring budgets using it stop on their next run.
  const remove = async (userId: Id, categoryId: Id): Promise<boolean> => {
    const session = await mongooseInstance.startSession();
    let deleted = false;
    try {
      await session.withTransaction(async () => {
        deleted = Boolean(await categories.deleteById(userId, categoryId, { session }));
        if (deleted) await transactions.clearCategory(userId, categoryId, { session });
      });
    } finally {
      await session.endSession();
    }
    return deleted;
  };

  return { remove };
};

const defaultService = createCategoryService(categoryRepository, transactionRepository);

export const { remove } = defaultService;
