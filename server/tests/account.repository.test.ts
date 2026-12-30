import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import * as accountRepository from '../repositories/account.repository.js';
import * as transactionRepository from '../repositories/transaction.repository.js';
import Account from '../models/account.model.js';
import Transaction from '../models/transaction.model.js';

let mongod: MongoMemoryServer;
const userId = new mongoose.Types.ObjectId();
const otherUserId = new mongoose.Types.ObjectId();

beforeAll(async () => {
  mongod = await MongoMemoryServer.create();
  await mongoose.connect(mongod.getUri());
}, 60000);

afterAll(async () => {
  await mongoose.disconnect();
  await mongod.stop();
});

afterEach(async () => {
  await Account.deleteMany({});
  await Transaction.deleteMany({});
});

describe('account.repository', () => {
  describe('findByUser', () => {
    it('only returns accounts belonging to the given user', async () => {
      await Account.create([
        { userId, name: 'Checking', type: 'checking', currency: 'USD', startingBalance: 0 },
        { userId: otherUserId, name: 'Other', type: 'checking', currency: 'USD', startingBalance: 0 },
      ]);

      const accounts = await accountRepository.findByUser(userId);

      expect(accounts).toHaveLength(1);
      expect(accounts[0]!.name).toBe('Checking');
    });

    it('applies an additional filter such as type or currency', async () => {
      await Account.create([
        { userId, name: 'Checking', type: 'checking', currency: 'USD', startingBalance: 0 },
        { userId, name: 'Savings', type: 'savings', currency: 'EUR', startingBalance: 0 },
      ]);

      const savingsOnly = await accountRepository.findByUser(userId, { type: 'savings' });

      expect(savingsOnly).toHaveLength(1);
      expect(savingsOnly[0]!.name).toBe('Savings');
    });
  });

  describe('unsetDefaultForUser / updateById', () => {
    it('clears isDefault on all of the user\'s accounts before a new one is set', async () => {
      const [a, b] = await Account.create([
        { userId, name: 'A', type: 'checking', currency: 'USD', startingBalance: 0, isDefault: true },
        { userId, name: 'B', type: 'checking', currency: 'USD', startingBalance: 0 },
      ]);

      await accountRepository.unsetDefaultForUser(userId);
      const updated = await accountRepository.updateById(userId, b!._id, { isDefault: true });

      expect(updated!.isDefault).toBe(true);
      const reloadedA = await Account.findById(a!._id).lean();
      expect(reloadedA!.isDefault).toBe(false);
    });
  });
});

describe('transaction.repository balance aggregations', () => {
  it('aggregateAccountBalance sums settled and all transactions separately', async () => {
    const accountId = new mongoose.Types.ObjectId();
    const categoryId = new mongoose.Types.ObjectId();

    await Transaction.create([
      { userId, accountId, categoryId, type: 'income', amount: 100, settled: true },
      { userId, accountId, categoryId, type: 'expense', amount: 30, settled: true },
      { userId, accountId, categoryId, type: 'income', amount: 50, settled: false }, // unsettled receivable
    ]);

    const agg = await transactionRepository.aggregateAccountBalance(userId, accountId);

    expect(agg!.incomeSettledMills).toBe(100000);
    expect(agg!.expenseSettledMills).toBe(30000);
    expect(agg!.incomeAllMills).toBe(150000);
    expect(agg!.expenseAllMills).toBe(30000);
  });

  it('aggregateBalancesByAccount groups every account of a user in a single query', async () => {
    const accountA = new mongoose.Types.ObjectId();
    const accountB = new mongoose.Types.ObjectId();
    const categoryId = new mongoose.Types.ObjectId();

    await Transaction.create([
      { userId, accountId: accountA, categoryId, type: 'income', amount: 100, settled: true },
      { userId, accountId: accountB, categoryId, type: 'expense', amount: 40, settled: true },
    ]);

    const balancesByAccount = await transactionRepository.aggregateBalancesByAccount(userId);

    expect(balancesByAccount.get(accountA.toString())!.incomeSettledMills).toBe(100000);
    expect(balancesByAccount.get(accountB.toString())!.expenseSettledMills).toBe(40000);
  });

  it('sums to the exact cent, where adding the stored floats directly would drift', async () => {
    const accountId = new mongoose.Types.ObjectId();
    const categoryId = new mongoose.Types.ObjectId();
    await Transaction.insertMany([
      ...Array.from({ length: 1000 }, () => ({ userId, accountId, categoryId, type: 'expense', amount: 0.1, settled: true })),
      ...Array.from({ length: 3 }, () => ({ userId, accountId, categoryId, type: 'income', amount: 0.1, settled: true })),
      { userId, accountId, categoryId, type: 'income', amount: 0.2, settled: true },
    ]);

    const agg = await transactionRepository.aggregateAccountBalance(userId, accountId);

    expect(agg!.expenseSettledMills).toBe(100000); // 1000 x 0.10
    expect(agg!.incomeSettledMills).toBe(500); // 0.1 + 0.1 + 0.1 + 0.2
  });

  it('turns each stored amount into an exact integer number of mills before adding', async () => {
    const accountId = new mongoose.Types.ObjectId();
    const categoryId = new mongoose.Types.ObjectId();
    // 1.15 * 1000 is 1149.9999999999998 in floating point
    await Transaction.insertMany([
      { userId, accountId, categoryId, type: 'expense', amount: 1.15, settled: true },
      { userId, accountId, categoryId, type: 'income', amount: 4.35, settled: true },
    ]);

    const agg = await transactionRepository.aggregateAccountBalance(userId, accountId);

    expect(agg!.expenseSettledMills).toBe(1150);
    expect(agg!.incomeSettledMills).toBe(4350);
  });

  it('sums 3-decimal currencies (KWD) exactly, without knowing the currency', async () => {
    const accountId = new mongoose.Types.ObjectId();
    const categoryId = new mongoose.Types.ObjectId();
    await Transaction.insertMany([
      { userId, accountId, categoryId, type: 'income', amount: 12.345, settled: true },
      { userId, accountId, categoryId, type: 'income', amount: 0.001, settled: true },
      { userId, accountId, categoryId, type: 'income', amount: 0.002, settled: true },
    ]);

    const agg = await transactionRepository.aggregateAccountBalance(userId, accountId);

    expect(agg!.incomeSettledMills).toBe(12348);
  });

  it('deleteByAccount only removes transactions for the given account and user', async () => {
    const accountId = new mongoose.Types.ObjectId();
    const otherAccountId = new mongoose.Types.ObjectId();
    const categoryId = new mongoose.Types.ObjectId();

    await Transaction.create([
      { userId, accountId, categoryId, type: 'income', amount: 10 },
      { userId, accountId: otherAccountId, categoryId, type: 'income', amount: 20 },
    ]);

    await transactionRepository.deleteByAccount(userId, accountId);

    expect(await Transaction.countDocuments({ accountId })).toBe(0);
    expect(await Transaction.countDocuments({ accountId: otherAccountId })).toBe(1);
  });
});
