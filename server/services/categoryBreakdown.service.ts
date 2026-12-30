import * as transactionRepository from "../repositories/transaction.repository.js";
import * as exchangeRateService from "./exchangeRate.service.js";
import type { CurrencyService } from "./exchangeRate.service.js";
import type { Id } from "../types/common.js";
import { fromMills, sumMills, toMills } from "../libs/utils/money.js";

type TransactionRepository = typeof transactionRepository;

interface CategoryBucket {
  name: string;
  icon: string | null;
  color: string | null;
  millsByCurrency: Record<string, number>; // integer mills
}

interface CategoryResult {
  categoryId: string;
  name: string;
  icon: string | null;
  color: string | null;
  total: number;
  percent: number;
}

interface GetTopCategoriesInput {
  type: string;
  targetCurrency: string;
  limit?: number;
  dateFormat: "%Y-%m" | "%Y";
}

export const createCategoryBreakdownService = (
  transactionRepository: TransactionRepository,
  currencyService: CurrencyService
) => {
  // Shared by the monthly and yearly breakdown endpoints: bucket by
  // period/category, convert each currency bucket into targetCurrency, then
  // sort and fold anything past `limit` into a single "Other" row.
  const getTopCategoriesByPeriod = async (userId: Id, { type, targetCurrency, limit, dateFormat }: GetTopCategoriesInput) => {
    const aggregated = await transactionRepository.aggregateCategoryTotalsByPeriod(userId, type, dateFormat);

    const periodMap: Record<string, Record<string, CategoryBucket>> = {};
    aggregated.forEach((item) => {
      const period = item._id.period;
      const catId = item._id.categoryId ? item._id.categoryId.toString() : "Uncategorized";
      if (!periodMap[period]) periodMap[period] = {};
      if (!periodMap[period][catId]) {
        periodMap[period][catId] = {
          name: item.categoryName || "Uncategorized",
          icon: item.icon || null,
          color: item.color || null,
          millsByCurrency: {},
        };
      }
      const currency = item._id.currency || targetCurrency;
      const sums = periodMap[period][catId].millsByCurrency;
      sums[currency] = (sums[currency] || 0) + item.totalMills;
    });

    const result: Record<string, CategoryResult[]> = {};

    for (const [period, categories] of Object.entries(periodMap)) {
      // Each category's per-currency totals are converted and rounded to the target currency
      // on their own, then the mills are added (see libs/utils/money.ts).
      const totals = await Promise.all(Object.entries(categories).map(async ([catId, cat]) => {
        const totalMills = sumMills(await Promise.all(Object.entries(cat.millsByCurrency).map(async ([currency, mills]) =>
          currency === targetCurrency
            ? mills
            : toMills(await currencyService.convertCurrency(fromMills(mills), currency, targetCurrency))
        )));
        return { catId, cat, totalMills };
      }));
      const allMills = sumMills(totals.map((t) => t.totalMills));
      const percentOf = (mills: number) => (allMills ? Number(((mills / allMills) * 100).toFixed(2)) : 0);

      const sorted = totals.sort((a, b) => b.totalMills - a.totalMills);
      const top = limit && sorted.length > limit ? sorted.slice(0, limit) : sorted;
      let categoriesArray: CategoryResult[] = top.map(({ catId, cat, totalMills }) => ({
        categoryId: catId,
        name: cat.name,
        icon: cat.icon,
        color: cat.color,
        total: fromMills(totalMills),
        percent: percentOf(totalMills),
      }));

      if (top.length < sorted.length) {
        const otherMills = sumMills(sorted.slice(top.length).map((t) => t.totalMills));
        categoriesArray = [
          ...categoriesArray,
          { categoryId: "Other", name: "Other", icon: null, color: null, total: fromMills(otherMills), percent: percentOf(otherMills) },
        ];
      }

      result[period] = categoriesArray;
    }

    return result;
  };

  return { getTopCategoriesByPeriod };
};

const defaultService = createCategoryBreakdownService(transactionRepository, exchangeRateService);

export const { getTopCategoriesByPeriod } = defaultService;
