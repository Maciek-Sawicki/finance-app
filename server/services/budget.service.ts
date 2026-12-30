import mongoose from "mongoose";
import * as budgetRepository from "../repositories/budget.repository.js";
import * as categoryRepository from "../repositories/category.repository.js";
import * as transactionRepository from "../repositories/transaction.repository.js";
import * as exchangeRateService from "./exchangeRate.service.js";
import type { CurrencyService } from "./exchangeRate.service.js";
import type { BudgetAttrs } from "../models/budget.model.js";
import type { Id, MongooseSessionFactory } from "../types/common.js";
import { fromMills, roundMoney, sumMills, toMills } from "../libs/utils/money.js";
import { DAY_MS, addDays, addMonths } from "../libs/utils/dates.js";

type BudgetRepository = typeof budgetRepository;
type CategoryRepository = typeof categoryRepository;
type TransactionRepository = typeof transactionRepository;

type LeanBudget = NonNullable<Awaited<ReturnType<BudgetRepository["findById"]>>>;
type UnpopulatedBudget = Awaited<ReturnType<BudgetRepository["findDueForRollover"]>>[number];
// What withProgress / spend calculations read - satisfied by both populated
// (API reads) and unpopulated (rollover job) budget documents.
// categoryId is null when populate finds the category deleted.
type BudgetLike = Pick<BudgetAttrs, "userId" | "amount" | "currency" | "startDate" | "endDate" | "carriedOver"> & {
  categoryId: LeanBudget["categoryId"] | mongoose.Types.ObjectId | null;
};

const domainError = (message: string, status: number): Error => Object.assign(new Error(message), { status });

const BUDGET_TYPES = ["fixed", "recurring"] as const;
const RECURRENCE_PERIODS = ["weekly", "monthly", "quarterly", "yearly"] as const;
type RecurrencePeriod = (typeof RECURRENCE_PERIODS)[number];
const MONTHS_PER_PERIOD: Record<Exclude<RecurrencePeriod, "weekly">, number> = { monthly: 1, quarterly: 3, yearly: 12 };

// Safety cap per series per run - a weekly budget a few years behind is well
// under this; a bug must not become an unbounded loop.
const MAX_PERIODS_PER_RUN = 500;

interface BudgetInput {
  categoryId?: Id;
  amount?: number;
  currency?: string;
  startDate?: Date | string;
  endDate?: Date | string;
  type?: string;
  recurrencePeriod?: string | null;
  carryOver?: boolean;
}

// The last day (inclusive) of a recurring period starting on `start`: the
// day before the next period starts. Month-based periods land on anchorDay
// (clamped to short months), so a series started on the 31st stays there.
export const periodEnd = (start: Date, period: RecurrencePeriod, anchorDay = start.getUTCDate()): Date => {
  const nextStart = period === "weekly" ? addDays(start, 7) : addMonths(start, MONTHS_PER_PERIOD[period], anchorDay);
  return addDays(nextStart, -1);
};

// A budget is active through the whole of its last day. Status is always
// derived from the dates: a stored flag went stale the moment a period ended.
export const statusOf = (budget: { endDate: Date }, now = new Date()): "active" | "completed" =>
  now.getTime() >= new Date(budget.endDate).getTime() + DAY_MS ? "completed" : "active";

// Mongo filter equivalent of statusOf, for listing by status.
const statusFilter = (status: string, now = new Date()) => {
  const lastActiveEnd = new Date(now.getTime() - DAY_MS);
  return status === "active" ? { endDate: { $gt: lastActiveEnd } } : { endDate: { $lte: lastActiveEnd } };
};

const toDate = (value: Date | string | undefined, field: string): Date => {
  const date = value === undefined ? new Date(NaN) : new Date(value);
  if (isNaN(date.getTime())) throw domainError(`Invalid ${field}.`, 400);
  return date;
};

// Validates a budget's full (merged) state and returns the stored shape:
// recurring budgets get endDate and anchorDay derived from startDate and the
// period, fixed ones keep their own endDate and lose the recurring fields.
// seriesAnchorDay overrides the start date's own day (see update).
const normalize = (data: BudgetInput, seriesAnchorDay?: number | null) => {
  const type = data.type ?? "fixed";
  if (!(BUDGET_TYPES as readonly string[]).includes(type)) throw domainError("type must be 'fixed' or 'recurring'.", 400);
  if (!data.currency) throw domainError("currency is required.", 400);
  const currency = data.currency;
  // Checked after rounding: 0.4 JPY rounds to 0.
  const amount = typeof data.amount === "number" ? roundMoney(data.amount, currency) : NaN;
  if (!(amount > 0)) throw domainError("amount must be a positive number.", 400);
  const startDate = toDate(data.startDate, "startDate");

  if (type === "recurring") {
    const period = data.recurrencePeriod;
    if (!period || !(RECURRENCE_PERIODS as readonly string[]).includes(period)) {
      throw domainError("Recurring budgets need a recurrencePeriod: weekly, monthly, quarterly or yearly.", 400);
    }
    const anchorDay = seriesAnchorDay ?? startDate.getUTCDate();
    return {
      type, amount, startDate, anchorDay,
      recurrencePeriod: period as RecurrencePeriod,
      endDate: periodEnd(startDate, period as RecurrencePeriod, anchorDay),
      carryOver: data.carryOver ?? false,
    };
  }

  if (data.recurrencePeriod) throw domainError("Fixed budgets cannot have recurrencePeriod.", 400);
  if (data.carryOver) throw domainError("Only recurring budgets can carry over unspent money.", 400);
  const endDate = toDate(data.endDate, "endDate");
  if (endDate < startDate) throw domainError("endDate must not be before startDate.", 400);
  return { type, amount, startDate, endDate, recurrencePeriod: null, anchorDay: null, carryOver: false };
};

export const createBudgetService = (
  budgetRepository: BudgetRepository,
  categoryRepository: CategoryRepository,
  transactionRepository: TransactionRepository,
  currencyService: CurrencyService,
  mongooseInstance: MongooseSessionFactory = mongoose
) => {
  const categoryIdOf = (budget: BudgetLike) =>
    budget.categoryId instanceof mongoose.Types.ObjectId ? budget.categoryId : budget.categoryId?._id ?? null;

  // This period's limit: the configured amount plus anything carried over.
  const limitOf = (budget: BudgetLike) => fromMills(toMills(budget.amount) + toMills(budget.carriedOver ?? 0));

  // Spend in the category over the budget's days, converted to `currency`:
  // per-currency totals converted and rounded to `currency`, then added as mills.
  const spentMills = async (budget: BudgetLike, currency: string) => {
    const categoryId = categoryIdOf(budget);
    // Category deleted: its transactions are uncategorized now, nothing to count.
    if (!categoryId) return 0;
    const byCurrency = await transactionRepository.aggregateCategorySpendByCurrency(
      budget.userId, categoryId, budget.startDate, addDays(budget.endDate, 1)
    );
    return sumMills(await Promise.all(
      byCurrency.map(async ({ _id: from, totalMills }) =>
        from === currency
          ? totalMills
          : toMills(await currencyService.convertCurrency(fromMills(totalMills), from as string, currency))
      )
    ));
  };

  const withProgress = async (budget: LeanBudget, targetCurrency: string) => {
    const limit = limitOf(budget);
    const [spent, convertedLimit] = await Promise.all([
      spentMills(budget, targetCurrency).then(fromMills),
      budget.currency === targetCurrency ? limit : currencyService.convertCurrency(limit, budget.currency, targetCurrency),
    ]);

    return {
      ...budget,
      status: statusOf(budget),
      limit,
      originalAmount: limit,
      originalCurrency: budget.currency,
      convertedAmount: roundMoney(convertedLimit, targetCurrency),
      spent,
      progress: convertedLimit > 0 ? (spent / convertedLimit) * 100 : 0,
      targetCurrency,
    };
  };

  const assertExpenseCategory = async (userId: Id, categoryId: Id) => {
    const category = await categoryRepository.findById(userId, categoryId);
    if (!category) throw domainError("Category not found.", 404);
    if (category.type !== "expense") throw domainError("Budget can only be assigned to an expense category.", 400);
  };

  const create = async (userId: Id, data: BudgetInput) => {
    const { categoryId, currency } = data;
    if (!categoryId || !data.amount || !currency || !data.startDate) {
      throw domainError("Missing required fields.", 400);
    }
    const fields = normalize(data);
    await assertExpenseCategory(userId, categoryId);

    return budgetRepository.create({ userId, categoryId, currency, ...fields } as mongoose.AnyKeys<BudgetAttrs>);
  };

  // `status` filters by the derived status (dates), not a stored field.
  const list = async (userId: Id, filter: { status?: string; type?: string }, targetCurrency: string) => {
    if (!targetCurrency) throw domainError("targetCurrency is required.", 400);
    if (filter.status && !["completed", "active"].includes(filter.status)) throw domainError("Invalid status parameter.", 400);

    const query: mongoose.QueryFilter<BudgetAttrs> = filter.status ? statusFilter(filter.status) : {};
    if (filter.type) query.type = filter.type as BudgetAttrs["type"];

    const budgets = await budgetRepository.findByUser(userId, query);
    return Promise.all(budgets.map((b) => withProgress(b, targetCurrency)));
  };

  const getById = async (userId: Id, budgetId: Id, targetCurrency: string) => {
    if (!targetCurrency) throw domainError("targetCurrency is required.", 400);

    const budget = await budgetRepository.findById(userId, budgetId);
    if (!budget) throw domainError("Budget not found.", 404);
    return withProgress(budget, targetCurrency);
  };

  // Validated against the merged state, so e.g. switching to "recurring"
  // without a period, or moving startDate past a fixed endDate, is rejected,
  // and a recurring budget's endDate follows a changed startDate/period.
  // Changing a period doesn't touch periods already created after it.
  const update = async (userId: Id, budgetId: Id, data: BudgetInput) => {
    const existing = await budgetRepository.findById(userId, budgetId);
    if (!existing) throw domainError("Budget not found.", 404);

    const merged: BudgetInput = {
      amount: data.amount ?? existing.amount,
      currency: data.currency ?? existing.currency,
      startDate: data.startDate ?? existing.startDate,
      endDate: data.endDate ?? existing.endDate,
      type: data.type ?? existing.type ?? undefined,
      recurrencePeriod: data.recurrencePeriod !== undefined ? data.recurrencePeriod : existing.recurrencePeriod,
      carryOver: data.carryOver ?? existing.carryOver ?? undefined,
    };
    // Switching a recurring budget to fixed drops its period and carry-over.
    if (data.type === "fixed" && existing.type === "recurring") {
      if (data.recurrencePeriod === undefined) merged.recurrencePeriod = null;
      if (data.carryOver === undefined) merged.carryOver = false;
    }

    // A series anchored to the 31st has a period starting on Feb 28. Unless the
    // start date is moved, editing that period must not re-anchor the series to
    // the 28th. A weekly series has no meaningful day of month to keep.
    const sameStart = toDate(merged.startDate, "startDate").getTime() === existing.startDate.getTime();
    const seriesAnchorDay = sameStart && existing.recurrencePeriod !== "weekly" ? existing.anchorDay : null;

    const updateData: mongoose.UpdateQuery<BudgetAttrs> = { ...normalize(merged, seriesAnchorDay) };
    if (data.currency !== undefined) updateData.currency = data.currency;

    const updated = await budgetRepository.updateById(userId, budgetId, updateData);
    if (!updated) throw domainError("Budget not found.", 404);
    return { ...updated, status: statusOf(updated) };
  };

  const remove = async (userId: Id, budgetId: Id) => {
    const deleted = await budgetRepository.deleteById(userId, budgetId);
    if (!deleted) throw domainError("Budget not found.", 404);
  };

  const getByType = async (userId: Id, status: string, targetCurrency: string) => {
    if (!["completed", "active"].includes(status)) throw domainError("Invalid status parameter.", 400);
    return list(userId, { status }, targetCurrency);
  };

  const getHistory = async (userId: Id, categoryId: Id, targetCurrency: string) => {
    if (!targetCurrency) throw domainError("targetCurrency is required.", 400);

    const budgets = await budgetRepository.findByCategory(userId, categoryId);
    return Promise.all(budgets.map((b) => withProgress(b, targetCurrency)));
  };

  // Creates the next period of one recurring series, and keeps going while
  // that one has also already ended (catch-up after downtime). Each step is
  // one Mongo transaction gated on markRolledOver's compare-and-swap, so a
  // concurrent run or a crash can't create a period twice or skip one.
  const rollOverSeries = async (first: UnpopulatedBudget, endedBy: Date): Promise<number> => {
    let current: UnpopulatedBudget = first;
    let created = 0;

    while (current.endDate <= endedBy && created < MAX_PERIODS_PER_RUN) {
      const category = await categoryRepository.findById(current.userId, current.categoryId);
      if (!category) {
        // Category deleted: end the series instead of retrying every run.
        await budgetRepository.markRolledOver(current._id);
        console.warn(`Budget ${current._id}: category gone, recurring series stopped.`);
        return created;
      }

      const carriedOver = current.carryOver
        ? fromMills(Math.max(0, toMills(limitOf(current)) - await spentMills(current, current.currency)))
        : 0;
      const startDate = addDays(current.endDate, 1);
      const period = current.recurrencePeriod as RecurrencePeriod;
      const nextData = {
        userId: current.userId,
        categoryId: current.categoryId,
        amount: current.amount,
        currency: current.currency,
        type: "recurring",
        recurrencePeriod: period,
        anchorDay: current.anchorDay ?? current.startDate.getUTCDate(),
        carryOver: current.carryOver,
        carriedOver,
        startDate,
        endDate: periodEnd(startDate, period, current.anchorDay ?? current.startDate.getUTCDate()),
      };

      const session = await mongooseInstance.startSession();
      let next: UnpopulatedBudget | null = null;
      try {
        await session.withTransaction(async () => {
          next = null;
          if (!(await budgetRepository.markRolledOver(current._id, { session }))) return;
          next = (await budgetRepository.create(nextData as mongoose.AnyKeys<BudgetAttrs>, { session })) as unknown as UnpopulatedBudget;
        });
      } finally {
        await session.endSession();
      }
      if (!next) break; // another run already created this period

      created++;
      current = next;
    }
    return created;
  };

  // Entry point for the rollover cron job. One failing series is logged and
  // skipped so it can't block everyone else's.
  const rollOverDue = async (now = new Date()): Promise<number> => {
    const endedBy = new Date(now.getTime() - DAY_MS); // the period's whole last day has passed
    const due = await budgetRepository.findDueForRollover(endedBy);
    let created = 0;
    for (const budget of due) {
      try {
        created += await rollOverSeries(budget, endedBy);
      } catch (err) {
        console.error(`Error rolling over budget ${budget._id}:`, err);
      }
    }
    return created;
  };

  return { create, list, getById, update, remove, getByType, getHistory, rollOverDue };
};

const defaultService = createBudgetService(budgetRepository, categoryRepository, transactionRepository, exchangeRateService);

export const { create, list, getById, update, remove, getByType, getHistory, rollOverDue } = defaultService;
