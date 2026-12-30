import { createAccountService } from '../services/account.service.js';
import * as accountRepository from '../repositories/account.repository.js';
import * as transactionRepository from '../repositories/transaction.repository.js';
import type { CurrencyService } from '../services/exchangeRate.service.js';
import { roundMoney } from '../libs/utils/money.js';

type AccountRepository = jest.Mocked<typeof accountRepository>;
type TransactionRepository = jest.Mocked<typeof transactionRepository>;
type LeanAccount = NonNullable<Awaited<ReturnType<typeof accountRepository.findById>>>;
type BalancesByAccount = Awaited<ReturnType<typeof transactionRepository.aggregateBalancesByAccount>>;
type BalanceAgg = Awaited<ReturnType<typeof transactionRepository.aggregateAccountBalance>>;

const createFakeAccountRepository = (): AccountRepository =>
  ({
    findByUser: jest.fn(),
    findById: jest.fn(),
    findDefault: jest.fn(),
    create: jest.fn(),
    updateById: jest.fn(),
    deleteById: jest.fn(),
    unsetDefaultForUser: jest.fn(),
  } as unknown as AccountRepository);

const createFakeTransactionRepository = (): TransactionRepository =>
  ({
    aggregateAccountBalance: jest.fn(),
    aggregateBalancesByAccount: jest.fn(),
    deleteByAccount: jest.fn(),
  } as unknown as TransactionRepository);

const createFakeCurrencyService = (): jest.Mocked<CurrencyService> =>
  ({
    getRates: jest.fn(),
    convertCurrency: jest.fn((amount: number) => Promise.resolve(amount)),
  } as unknown as jest.Mocked<CurrencyService>);

// Same arithmetic and error as the real exchangeRate.service.convertCurrency,
// over a fixed USD-based rate table.
const convertWithRates = (rates: Record<string, number>) => async (amount: number, from: string, to: string) => {
  if (!rates[from] || !rates[to]) throw new Error(`Unsupported currency: ${from} or ${to}`);
  return roundMoney((amount / rates[from]!) * rates[to]!, to);
};

// Tests use readable string ids ('acc1', 'user1') instead of real
// ObjectIds - this one cast is where that convenience lives, so every call
// site below just gets a properly-typed LeanAccount for free.
type AccountOverrides = Partial<Omit<LeanAccount, '_id' | 'userId'> & { _id: string; userId: string }>;

const account = (overrides: AccountOverrides = {}): LeanAccount =>
  ({
    _id: 'acc1',
    userId: 'user1',
    name: 'Checking',
    type: 'checking',
    currency: 'USD',
    startingBalance: 100,
    isDefault: false,
    ...overrides,
  } as unknown as LeanAccount);

describe('account.service', () => {
  describe('list', () => {
    it('computes balances with a single batched aggregation instead of one per account', async () => {
      const accountRepository = createFakeAccountRepository();
      const transactionRepository = createFakeTransactionRepository();
      accountRepository.findByUser.mockResolvedValue([account({ _id: 'acc1' }), account({ _id: 'acc2' })]);
      transactionRepository.aggregateBalancesByAccount.mockResolvedValue(
        new Map([
          ['acc1', { incomeSettledMills: 50000, expenseSettledMills: 20000, incomeAllMills: 50000, expenseAllMills: 20000 }],
          ['acc2', { incomeSettledMills: 0, expenseSettledMills: 0, incomeAllMills: 0, expenseAllMills: 0 }],
        ]) as unknown as BalancesByAccount
      );
      const service = createAccountService(accountRepository, transactionRepository, createFakeCurrencyService());

      const result = await service.list('user1');

      expect(transactionRepository.aggregateBalancesByAccount).toHaveBeenCalledTimes(1);
      expect(result).toEqual([
        expect.objectContaining({ _id: 'acc1', balance: 130, balanceAfterRP: 130 }),
        expect.objectContaining({ _id: 'acc2', balance: 100, balanceAfterRP: 100 }),
      ]);
    });

    it('returns an empty array without querying transactions when the user has no accounts', async () => {
      const accountRepository = createFakeAccountRepository();
      const transactionRepository = createFakeTransactionRepository();
      accountRepository.findByUser.mockResolvedValue([]);
      const service = createAccountService(accountRepository, transactionRepository, createFakeCurrencyService());

      const result = await service.list('user1');

      expect(result).toEqual([]);
      expect(transactionRepository.aggregateBalancesByAccount).not.toHaveBeenCalled();
    });

    it('forwards an optional filter (e.g. type/currency) to the repository', async () => {
      const accountRepository = createFakeAccountRepository();
      const transactionRepository = createFakeTransactionRepository();
      accountRepository.findByUser.mockResolvedValue([]);
      const service = createAccountService(accountRepository, transactionRepository, createFakeCurrencyService());

      await service.list('user1', { type: 'savings' });

      expect(accountRepository.findByUser).toHaveBeenCalledWith('user1', { type: 'savings' });
    });
  });

  describe('getById / getDefault', () => {
    it('returns null when the account does not exist', async () => {
      const accountRepository = createFakeAccountRepository();
      const transactionRepository = createFakeTransactionRepository();
      accountRepository.findById.mockResolvedValue(null);
      const service = createAccountService(accountRepository, transactionRepository, createFakeCurrencyService());

      expect(await service.getById('user1', 'missing')).toBeNull();
      expect(transactionRepository.aggregateAccountBalance).not.toHaveBeenCalled();
    });

    it('attaches balance and balanceAfterRP for a found account', async () => {
      const accountRepository = createFakeAccountRepository();
      const transactionRepository = createFakeTransactionRepository();
      accountRepository.findDefault.mockResolvedValue(account({ startingBalance: 1000 }));
      transactionRepository.aggregateAccountBalance.mockResolvedValue({
        incomeSettledMills: 100000, expenseSettledMills: 300000, incomeAllMills: 150000, expenseAllMills: 300000,
      } as unknown as BalanceAgg);
      const service = createAccountService(accountRepository, transactionRepository, createFakeCurrencyService());

      const result = await service.getDefault('user1');

      expect(result!.balance).toBe(800);
      expect(result!.balanceAfterRP).toBe(850);
    });
  });

  describe('remove', () => {
    it('does not cascade-delete transactions when the account was not found', async () => {
      const accountRepository = createFakeAccountRepository();
      const transactionRepository = createFakeTransactionRepository();
      accountRepository.deleteById.mockResolvedValue(null);
      const service = createAccountService(accountRepository, transactionRepository, createFakeCurrencyService());

      const result = await service.remove('user1', 'missing');

      expect(result).toBe(false);
      expect(transactionRepository.deleteByAccount).not.toHaveBeenCalled();
    });

    it('cascade-deletes transactions after deleting the account', async () => {
      const accountRepository = createFakeAccountRepository();
      const transactionRepository = createFakeTransactionRepository();
      accountRepository.deleteById.mockResolvedValue(account());
      const service = createAccountService(accountRepository, transactionRepository, createFakeCurrencyService());

      const result = await service.remove('user1', 'acc1');

      expect(result).toBe(true);
      expect(transactionRepository.deleteByAccount).toHaveBeenCalledWith('user1', 'acc1');
    });
  });

  describe('setDefault', () => {
    it('unsets every other account before setting the new default', async () => {
      const accountRepository = createFakeAccountRepository();
      const transactionRepository = createFakeTransactionRepository();
      accountRepository.updateById.mockResolvedValue(account({ isDefault: true }));
      transactionRepository.aggregateAccountBalance.mockResolvedValue(null as unknown as BalanceAgg);
      const service = createAccountService(accountRepository, transactionRepository, createFakeCurrencyService());

      await service.setDefault('user1', 'acc1');

      expect(accountRepository.unsetDefaultForUser).toHaveBeenCalledWith('user1');
      expect(accountRepository.unsetDefaultForUser.mock.invocationCallOrder[0])
        .toBeLessThan(accountRepository.updateById.mock.invocationCallOrder[0]);
    });

    it('returns null when the target account does not exist', async () => {
      const accountRepository = createFakeAccountRepository();
      const transactionRepository = createFakeTransactionRepository();
      accountRepository.updateById.mockResolvedValue(null);
      const service = createAccountService(accountRepository, transactionRepository, createFakeCurrencyService());

      expect(await service.setDefault('user1', 'missing')).toBeNull();
    });
  });

  describe('getTotalBalance', () => {
    it('converts every account balance into the requested base currency', async () => {
      const accountRepository = createFakeAccountRepository();
      const transactionRepository = createFakeTransactionRepository();
      const currencyService = createFakeCurrencyService();

      accountRepository.findByUser.mockResolvedValue([
        account({ _id: 'acc1', currency: 'USD', startingBalance: 100 }),
        account({ _id: 'acc2', currency: 'EUR', startingBalance: 100 }),
      ]);
      transactionRepository.aggregateBalancesByAccount.mockResolvedValue(new Map());
      currencyService.convertCurrency.mockImplementation(convertWithRates({ USD: 1, EUR: 0.5 }));

      const service = createAccountService(accountRepository, transactionRepository, currencyService);
      const result = await service.getTotalBalance('user1', 'EUR');

      // acc1: 100 USD -> EUR = 100 / 1 * 0.5 = 50; acc2: 100 EUR -> EUR = 100 / 0.5 * 0.5 = 100
      expect(result).toEqual({ totalBalance: 150, totalAfterRP: 150 });
    });

    it('is zero when the user has no accounts yet', async () => {
      const accountRepository = createFakeAccountRepository();
      const transactionRepository = createFakeTransactionRepository();
      accountRepository.findByUser.mockResolvedValue([]);
      const service = createAccountService(accountRepository, transactionRepository, createFakeCurrencyService());

      expect(await service.getTotalBalance('user1', 'USD')).toEqual({ totalBalance: 0, totalAfterRP: 0 });
    });

    it('throws for an unsupported currency', async () => {
      const accountRepository = createFakeAccountRepository();
      const transactionRepository = createFakeTransactionRepository();
      const currencyService = createFakeCurrencyService();

      accountRepository.findByUser.mockResolvedValue([account({ currency: 'XYZ' })]);
      transactionRepository.aggregateBalancesByAccount.mockResolvedValue(new Map());
      currencyService.convertCurrency.mockImplementation(convertWithRates({ USD: 1 }));

      const service = createAccountService(accountRepository, transactionRepository, currencyService);

      await expect(service.getTotalBalance('user1', 'USD')).rejects.toThrow('Unsupported currency');
    });
  });
});
