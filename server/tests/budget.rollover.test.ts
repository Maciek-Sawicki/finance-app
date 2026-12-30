import mongoose from 'mongoose';
import { MongoMemoryReplSet } from 'mongodb-memory-server';
import { createBudgetService } from '../services/budget.service.js';
import * as budgetRepository from '../repositories/budget.repository.js';
import * as categoryRepository from '../repositories/category.repository.js';
import * as transactionRepository from '../repositories/transaction.repository.js';
import type { CurrencyService } from '../services/exchangeRate.service.js';
import Account from '../models/account.model.js';
import Budget from '../models/budget.model.js';
import Category from '../models/category.model.js';
import Transaction from '../models/transaction.model.js';

// Each new period is created in a multi-document transaction, which needs a
// replica set (see transfer.integration.test.ts).
let replset: MongoMemoryReplSet;

beforeAll(async () => {
  replset = await MongoMemoryReplSet.create({ replSet: { count: 1 } });
  await mongoose.connect(replset.getUri());
}, 60000);

afterAll(async () => {
  await mongoose.disconnect();
  await replset.stop();
});

afterEach(async () => {
  await Promise.all([Account.deleteMany({}), Budget.deleteMany({}), Category.deleteMany({}), Transaction.deleteMany({})]);
});

const currencyService = { convertCurrency: jest.fn(async (amount: number) => amount) } as unknown as CurrencyService;
const service = createBudgetService(budgetRepository, categoryRepository, transactionRepository, currencyService);

const setup = async () => {
  const userId = new mongoose.Types.ObjectId();
  const account = await Account.create({ userId, name: 'Checking', type: 'checking', currency: 'PLN', startingBalance: 0 });
  const category = await Category.create({ userId, name: 'Groceries', type: 'expense' });
  const spend = (date: string, amount: number) =>
    Transaction.create({ userId, accountId: account._id, categoryId: category._id, type: 'expense', amount, settled: true, date: new Date(date) });
  return { userId, category, spend };
};

const periods = async () =>
  (await Budget.find().sort({ startDate: 1 }).lean()).map((b) => ({
    start: b.startDate.toISOString().slice(0, 10),
    end: b.endDate.toISOString().slice(0, 10),
    carriedOver: b.carriedOver,
    rolledOver: b.rolledOver,
  }));

describe('budget.service.rollOverDue (integration, real MongoDB transactions)', () => {
  it('creates every missed period, carrying unspent money forward, and is idempotent', async () => {
    const { userId, category, spend } = await setup();
    await service.create(userId, {
      categoryId: category._id, amount: 500, currency: 'PLN', startDate: '2026-01-01',
      type: 'recurring', recurrencePeriod: 'monthly', carryOver: true,
    });
    await spend('2026-01-10', 300);
    await spend('2026-01-31T18:00:00Z', 50); // evening of the last day still counts
    await spend('2026-02-05', 600);

    expect(await service.rollOverDue(new Date('2026-03-15T12:00:00Z'))).toBe(2);
    expect(await service.rollOverDue(new Date('2026-03-15T12:00:00Z'))).toBe(0);

    expect(await periods()).toEqual([
      { start: '2026-01-01', end: '2026-01-31', carriedOver: 0, rolledOver: true },
      // January: 500 - 350 spent = 150 carried
      { start: '2026-02-01', end: '2026-02-28', carriedOver: 150, rolledOver: true },
      // February: limit 650, 600 spent = 50 carried; March is still running
      { start: '2026-03-01', end: '2026-03-31', carriedOver: 50, rolledOver: false },
    ]);
  });

  it('never carries over a negative amount after overspending', async () => {
    const { userId, category, spend } = await setup();
    await service.create(userId, {
      categoryId: category._id, amount: 100, currency: 'PLN', startDate: '2026-01-01',
      type: 'recurring', recurrencePeriod: 'monthly', carryOver: true,
    });
    await spend('2026-01-10', 180);

    await service.rollOverDue(new Date('2026-02-01T00:30:00Z'));

    expect((await periods())[1]).toMatchObject({ start: '2026-02-01', carriedOver: 0 });
  });

  it('does not roll over a period before its last day is over, nor fixed budgets', async () => {
    const { userId, category } = await setup();
    await service.create(userId, { categoryId: category._id, amount: 100, currency: 'PLN', startDate: '2026-01-01', type: 'recurring', recurrencePeriod: 'monthly' });
    await service.create(userId, { categoryId: category._id, amount: 100, currency: 'PLN', startDate: '2026-01-01', endDate: '2026-01-31' });

    expect(await service.rollOverDue(new Date('2026-01-31T23:59:00Z'))).toBe(0);
    expect(await service.rollOverDue(new Date('2026-02-01T00:00:00Z'))).toBe(1);
    expect(await Budget.countDocuments()).toBe(3);
  });

  it('two concurrent runs create each period only once', async () => {
    const { userId, category } = await setup();
    await service.create(userId, { categoryId: category._id, amount: 100, currency: 'PLN', startDate: '2026-01-05', type: 'recurring', recurrencePeriod: 'weekly' });

    const now = new Date('2026-02-01T12:00:00Z');
    const [a, b] = await Promise.all([service.rollOverDue(now), service.rollOverDue(now)]);

    // Jan 5-11, 12-18 and 19-25 have ended -> 3 new periods; Jan 26 - Feb 1 is still running
    expect(a + b).toBe(3);
    expect((await periods()).map((p) => p.start)).toEqual(['2026-01-05', '2026-01-12', '2026-01-19', '2026-01-26']);
  });

  it('stops the series when the budget\'s category was deleted', async () => {
    const { userId, category } = await setup();
    await service.create(userId, { categoryId: category._id, amount: 100, currency: 'PLN', startDate: '2026-01-01', type: 'recurring', recurrencePeriod: 'monthly' });
    await Category.updateOne({ _id: category._id }, { $set: { isDeleted: true } });

    expect(await service.rollOverDue(new Date('2026-03-01'))).toBe(0);
    expect(await periods()).toEqual([expect.objectContaining({ start: '2026-01-01', rolledOver: true })]);
  });
});
