import * as transactionRepository from "../repositories/transaction.repository.js";
import * as exchangeRateService from "./exchangeRate.service.js";
import type { CurrencyService } from "./exchangeRate.service.js";
import type { Id } from "../types/common.js";
import { fromCents, sumCents, toCents } from "../libs/utils/money.js";

type TransactionRepository = typeof transactionRepository;

interface CategoryBucket {
  name: string;
  icon: string | null;
  color: string | null;
  centsByCurrency: Record<string, number>; // integer cents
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
          centsByCurrency: {},
        };
      }
      const currency = item._id.currency || targetCurrency;
      const sums = periodMap[period][catId].centsByCurrency;
      sums[currency] = (sums[currency] || 0) + item.totalCents;
    });

    const result: Record<string, CategoryResult[]> = {};

    for (const [period, categories] of Object.entries(periodMap)) {
      // Each category's per-currency totals are converted and rounded to cents
      // on their own, then the cents are added (see libs/utils/money.ts).
      const totals = await Promise.all(Object.entries(categories).map(async ([catId, cat]) => {
        const totalCents = sumCents(await Promise.all(Object.entries(cat.centsByCurrency).map(async ([currency, cents]) =>
          currency === targetCurrency
            ? cents
            : toCents(await currencyService.convertCurrency(fromCents(cents), currency, targetCurrency))
        )));
        return { catId, cat, totalCents };
      }));
      const allCents = sumCents(totals.map((t) => t.totalCents));
      const percentOf = (cents: number) => (allCents ? Number(((cents / allCents) * 100).toFixed(2)) : 0);

      const sorted = totals.sort((a, b) => b.totalCents - a.totalCents);
      const top = limit && sorted.length > limit ? sorted.slice(0, limit) : sorted;
      let categoriesArray: CategoryResult[] = top.map(({ catId, cat, totalCents }) => ({
        categoryId: catId,
        name: cat.name,
        icon: cat.icon,
        color: cat.color,
        total: fromCents(totalCents),
        percent: percentOf(totalCents),
      }));

      if (top.length < sorted.length) {
        const otherCents = sumCents(sorted.slice(top.length).map((t) => t.totalCents));
        categoriesArray = [
          ...categoriesArray,
          { categoryId: "Other", name: "Other", icon: null, color: null, total: fromCents(otherCents), percent: percentOf(otherCents) },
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
