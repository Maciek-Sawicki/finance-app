import * as transactionRepository from "../repositories/transaction.repository.js";
import * as exchangeRateService from "./exchangeRate.service.js";
import type { CurrencyService } from "./exchangeRate.service.js";
import type { Id } from "../types/common.js";
import { fromCents, sumCents, toCents } from "../libs/utils/money.js";

type TransactionRepository = typeof transactionRepository;

// Integer cents per currency.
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
    aggregated.forEach(({ _id: { month, type, currency }, totalCents }) => {
      const resolvedCurrency = currency || targetCurrency;
      if (!monthMap[month]) monthMap[month] = { income: {}, expense: {} };
      const bucket = monthMap[month][type as "income" | "expense"];
      bucket[resolvedCurrency] = (bucket[resolvedCurrency] || 0) + totalCents;
    });

    // Each currency's total is converted and rounded to cents on its own,
    // then the cents are added (see libs/utils/money.ts).
    const toTargetCents = async (bucket: CurrencyTotals): Promise<number> =>
      sumCents(await Promise.all(Object.entries(bucket).map(async ([currency, cents]) =>
        currency === targetCurrency
          ? cents
          : toCents(await currencyService.convertCurrency(fromCents(cents), currency, targetCurrency))
      )));

    const result: Record<string, MonthSummary> = {};
    for (const [month, data] of Object.entries(monthMap)) {
      const [incomeCents, expenseCents] = await Promise.all([toTargetCents(data.income), toTargetCents(data.expense)]);

      result[month] = {
        totalIncome: fromCents(incomeCents),
        totalExpense: fromCents(expenseCents),
        profit: fromCents(incomeCents - expenseCents),
        e_i_ratio: incomeCents !== 0 ? Number(((expenseCents / incomeCents) * 100).toFixed(2)) : null,
      };
    }

    return result;
  };

  return { getMonthlySummary };
};

const defaultService = createSummaryService(transactionRepository, exchangeRateService);

export const { getMonthlySummary } = defaultService;
