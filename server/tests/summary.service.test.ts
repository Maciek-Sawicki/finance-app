import { createSummaryService } from '../services/summary.service.js';
import * as transactionRepository from '../repositories/transaction.repository.js';
import type { CurrencyService } from '../services/exchangeRate.service.js';

type TransactionRepository = jest.Mocked<typeof transactionRepository>;

const createFakeTransactionRepository = (): TransactionRepository =>
  ({
    aggregateMonthlySummary: jest.fn(),
  } as unknown as TransactionRepository);

const createFakeCurrencyService = (): jest.Mocked<CurrencyService> =>
  ({
    convertCurrency: jest.fn((amount: number) => Promise.resolve(amount)),
  } as unknown as jest.Mocked<CurrencyService>);

describe('summary.service', () => {
  describe('getMonthlySummary', () => {
    it('sums per month/type from the aggregation without re-querying transactions', async () => {
      const transactionRepository = createFakeTransactionRepository();
      transactionRepository.aggregateMonthlySummary.mockResolvedValue([
        { _id: { month: '2026-01', type: 'income', currency: 'USD' }, totalMills: 1000000 },
        { _id: { month: '2026-01', type: 'expense', currency: 'USD' }, totalMills: 400000 },
      ]);
      const service = createSummaryService(transactionRepository, createFakeCurrencyService());

      const result = await service.getMonthlySummary('user1', 'USD');

      expect(transactionRepository.aggregateMonthlySummary).toHaveBeenCalledWith('user1');
      expect(result).toEqual({
        '2026-01': { totalIncome: 1000, totalExpense: 400, profit: 600, e_i_ratio: 40 },
      });
    });

    it('converts each currency\'s monthly total once, not a rounded per-unit rate', async () => {
      const transactionRepository = createFakeTransactionRepository();
      const currencyService = createFakeCurrencyService();
      transactionRepository.aggregateMonthlySummary.mockResolvedValue([
        { _id: { month: '2026-01', type: 'income', currency: 'EUR' }, totalMills: 100000 },
      ]);
      currencyService.convertCurrency.mockResolvedValue(200);
      const service = createSummaryService(transactionRepository, currencyService);

      const result = await service.getMonthlySummary('user1', 'USD');

      expect(currencyService.convertCurrency).toHaveBeenCalledTimes(1);
      expect(currencyService.convertCurrency).toHaveBeenCalledWith(100, 'EUR', 'USD');
      expect(result['2026-01']!.totalIncome).toBe(200);
    });

    it('returns a null e_i_ratio when there was no income that month', async () => {
      const transactionRepository = createFakeTransactionRepository();
      transactionRepository.aggregateMonthlySummary.mockResolvedValue([
        { _id: { month: '2026-01', type: 'expense', currency: 'USD' }, totalMills: 50000 },
      ]);
      const service = createSummaryService(transactionRepository, createFakeCurrencyService());

      const result = await service.getMonthlySummary('user1', 'USD');

      expect(result['2026-01']!.e_i_ratio).toBeNull();
    });

    it('returns an empty object when there is nothing to summarize', async () => {
      const transactionRepository = createFakeTransactionRepository();
      transactionRepository.aggregateMonthlySummary.mockResolvedValue([]);
      const service = createSummaryService(transactionRepository, createFakeCurrencyService());

      expect(await service.getMonthlySummary('user1', 'USD')).toEqual({});
    });
  });
});
