import * as transactionRepository from "../repositories/transaction.repository.js";
import * as exchangeRateService from "./exchangeRate.service.js";
import type { CurrencyService } from "./exchangeRate.service.js";
import type { Id } from "../types/common.js";
import { fromMills, sumMills, toMills } from "../libs/utils/money.js";

type TransactionRepository = typeof transactionRepository;

// Integer mills per currency.
interface CurrencyTotals {
  [currency: string]: number;
}

interface MonthBucket {
  income: CurrencyTotals;
  expense: CurrencyTotals;
}

interface MonthSummary {
  totalIncome: number;
  totalExpense: number;
  profit: number;
  e_i_ratio: number | null;
}

export const createSummaryService = (transactionRepository: TransactionRepository, currencyService: CurrencyService) => {
  const getMonthlySummary = async (userId: Id, targetCurrency: string): Promise<Record<string, MonthSummary>> => {
    const aggregated = await transactionRepository.aggregateMonthlySummary(userId);

    const monthMap: Record<string, MonthBucket> = {};
    aggregated.forEach(({ _id: { month, type, currency }, totalMills }) => {
      const resolvedCurrency = currency || targetCurrency;
      if (!monthMap[month]) monthMap[month] = { income: {}, expense: {} };
      const bucket = monthMap[month][type as "income" | "expense"];
      bucket[resolvedCurrency] = (bucket[resolvedCurrency] || 0) + totalMills;
    });

    // Each currency's total is converted and rounded to the target currency on its own,
    // then the mills are added (see libs/utils/money.ts).
    const toTargetMills = async (bucket: CurrencyTotals): Promise<number> =>
      sumMills(await Promise.all(Object.entries(bucket).map(async ([currency, mills]) =>
        currency === targetCurrency
          ? mills
          : toMills(await currencyService.convertCurrency(fromMills(mills), currency, targetCurrency))
      )));

    const result: Record<string, MonthSummary> = {};
    for (const [month, data] of Object.entries(monthMap)) {
      const [incomeMills, expenseMills] = await Promise.all([toTargetMills(data.income), toTargetMills(data.expense)]);

      result[month] = {
        totalIncome: fromMills(incomeMills),
        totalExpense: fromMills(expenseMills),
        profit: fromMills(incomeMills - expenseMills),
        e_i_ratio: incomeMills !== 0 ? Number(((expenseMills / incomeMills) * 100).toFixed(2)) : null,
      };
    }

    return result;
  };

  return { getMonthlySummary };
};

const defaultService = createSummaryService(transactionRepository, exchangeRateService);

export const { getMonthlySummary } = defaultService;
