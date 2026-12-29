import mongoose from "mongoose";
import * as recurringTransactionRepository from "../repositories/recurringTransaction.repository.js";
import * as accountRepository from "../repositories/account.repository.js";
import * as categoryRepository from "../repositories/category.repository.js";
import * as transactionRepository from "../repositories/transaction.repository.js";
import type { RecurringTransactionAttrs, RecurringTransactionDocument } from "../models/recurringTransaction.model.js";
import type { TransactionAttrs } from "../models/transaction.model.js";
import type { Id, MongooseSessionFactory } from "../types/common.js";
import { calculateNextDate } from "./recurringSchedule.js";
import { roundMoney } from "../libs/utils/money.js";

type RecurringTransactionRepository = typeof recurringTransactionRepository;
type AccountRepository = typeof accountRepository;
type CategoryRepository = typeof categoryRepository;
type TransactionRepository = typeof transactionRepository;

// Only these category types map onto a Transaction's income/expense type.
const isTransactionType = (type: string): type is "income" | "expense" => type === "income" || type === "expense";

// Safety cap per rule per run: a daily rule a year behind books 365 rows,
// but a scheduling bug must not turn into an unbounded loop.
const MAX_OCCURRENCES_PER_RUN = 1000;

interface RecurringTransactionInput {
  name?: string;
  categoryId?: Id;
  accountId?: Id;
  amount?: number;
  frequency?: string;
  customInterval?: RecurringTransactionAttrs["customInterval"];
  nextDueDate?: Date | string;
  description?: string;
  isActive?: boolean;
  settled?: boolean;
}

const domainError = (message: string, status: number): Error => Object.assign(new Error(message), { status });

// Explicit per-field checks (rather than looping over a field-name array)
// so each assignment stays type-checked - TypeScript can't prove
// result[field] = data[field] is safe when field is a generic union of keys.
const whitelist = (data: RecurringTransactionInput): RecurringTransactionInput => {
  const result: RecurringTransactionInput = {};
  if (data.name !== undefined) result.name = data.name;
  if (data.categoryId !== undefined) result.categoryId = data.categoryId;
  if (data.accountId !== undefined) result.accountId = data.accountId;
  if (data.amount !== undefined) result.amount = roundMoney(data.amount);
  if (data.frequency !== undefined) result.frequency = data.frequency;
  if (data.customInterval !== undefined) result.customInterval = data.customInterval;
  if (data.nextDueDate !== undefined) result.nextDueDate = data.nextDueDate;
  if (data.description !== undefined) result.description = data.description;
  if (data.isActive !== undefined) result.isActive = data.isActive;
  if (data.settled !== undefined) result.settled = data.settled;
  return result;
};

export const createRecurringTransactionService = (
  repository: RecurringTransactionRepository,
  accountRepository: AccountRepository,
  categoryRepository: CategoryRepository,
  transactions: TransactionRepository = transactionRepository,
  mongooseInstance: MongooseSessionFactory = mongoose
) => {
  // accountId/categoryId come from the client - without checking they
  // actually belong to this user, a caller could point a recurring
  // transaction at someone else's account/category.
  const assertOwnedRefs = async (userId: Id, data: Pick<RecurringTransactionInput, "accountId" | "categoryId">) => {
    if (data.accountId !== undefined) {
      const account = await accountRepository.findById(userId, data.accountId);
      if (!account) throw domainError("Account not found", 404);
    }
    if (data.categoryId !== undefined) {
      const category = await categoryRepository.findById(userId, data.categoryId);
      if (!category) throw domainError("Category not found", 404);
      if (!isTransactionType(category.type)) throw domainError("Category must be an income or expense category", 400);
    }
  };

  const list = (userId: Id) => repository.findByUser(userId);

  const getById = async (userId: Id, id: Id) => {
    const transaction = await repository.findById(userId, id);
    if (!transaction) throw domainError("Recurring transaction not found", 404);
    return transaction;
  };

  // The schedule's anchor day follows whatever nextDueDate the user sets, so
  // editing the date re-anchors the rule (see recurringSchedule.ts).
  const withAnchorDay = (fields: RecurringTransactionInput) =>
    fields.nextDueDate !== undefined ? { ...fields, anchorDay: new Date(fields.nextDueDate).getUTCDate() } : fields;

  const create = async (userId: Id, data: RecurringTransactionInput) => {
    await assertOwnedRefs(userId, data);
    return repository.create({ ...withAnchorDay(whitelist(data)), userId } as mongoose.AnyKeys<RecurringTransactionAttrs>);
  };

  const update = async (userId: Id, id: Id, data: RecurringTransactionInput) => {
    await assertOwnedRefs(userId, data);
    const updated = await repository.updateById(userId, id, withAnchorDay(whitelist(data)) as Partial<RecurringTransactionAttrs>);
    if (!updated) throw domainError("Recurring transaction not found", 404);
    return updated;
  };

  const remove = async (userId: Id, id: Id) => {
    const deleted = await repository.deleteById(userId, id);
    if (!deleted) throw domainError("Recurring transaction not found", 404);
    return deleted;
  };

  const toggleActive = async (userId: Id, id: Id) => {
    const toggled = await repository.toggleActive(userId, id);
    if (!toggled) throw domainError("Recurring transaction not found", 404);
    return toggled;
  };

  // Books every occurrence of one rule that is due by `now`, each dated on its
  // own due date. Each occurrence is one Mongo transaction: the Transaction is
  // written only if this run wins the nextDueDate compare-and-swap, so a crash
  // or a concurrent run can neither lose nor duplicate an occurrence.
  const processRule = async (rule: RecurringTransactionDocument, now: Date): Promise<number> => {
    const [account, category] = await Promise.all([
      accountRepository.findById(rule.userId, rule.accountId),
      categoryRepository.findById(rule.userId, rule.categoryId),
    ]);
    if (!account || !category || !isTransactionType(category.type)) {
      // Account/category deleted (or retyped) since the rule was set up -
      // retrying every run can't succeed, so switch the rule off visibly.
      await repository.deactivate(rule._id);
      console.warn(`Recurring '${rule.name}' (${rule._id}) deactivated: account or category no longer usable.`);
      return 0;
    }
    const type = category.type;

    let dueDate = new Date(rule.nextDueDate);
    let booked = 0;
    while (dueDate <= now && booked < MAX_OCCURRENCES_PER_RUN) {
      const nextDate = calculateNextDate({
        frequency: rule.frequency, customInterval: rule.customInterval, anchorDay: rule.anchorDay, nextDueDate: dueDate,
      });
      if (nextDate <= dueDate) throw new Error(`Schedule for '${rule.name}' does not move forward.`);

      const session = await mongooseInstance.startSession();
      let won = false;
      try {
        await session.withTransaction(async () => {
          won = await repository.advanceNextDueDate(rule._id, dueDate, nextDate, { session });
          if (!won) return;
          await transactions.create({
            userId: rule.userId,
            categoryId: rule.categoryId,
            accountId: rule.accountId,
            type,
            amount: rule.amount,
            date: dueDate,
            settled: rule.settled,
            description: rule.description,
          } as mongoose.AnyKeys<TransactionAttrs>, { session });
        });
      } finally {
        await session.endSession();
      }
      if (!won) break; // another run already handled this occurrence

      booked++;
      dueDate = nextDate;
    }
    return booked;
  };

  // Entry point for the cron job. One failing rule is logged and skipped so it
  // can't block every other user's rules.
  const processDue = async (now = new Date()): Promise<number> => {
    const due = await repository.findDue(now);
    let booked = 0;
    for (const rule of due) {
      try {
        booked += await processRule(rule, now);
      } catch (err) {
        console.error(`Error processing recurring '${rule.name}' (${rule._id}):`, err);
      }
    }
    return booked;
  };

  return { list, getById, create, update, remove, toggleActive, processDue };
};

const defaultService = createRecurringTransactionService(recurringTransactionRepository, accountRepository, categoryRepository);

export const { list, getById, create, update, remove, toggleActive, processDue } = defaultService;
