import mongoose from 'mongoose';
import { MongoMemoryReplSet } from 'mongodb-memory-server';
import { createRecurringTransactionService } from '../services/recurringTransaction.service.js';
import * as recurringTransactionRepository from '../repositories/recurringTransaction.repository.js';
import * as accountRepository from '../repositories/account.repository.js';
import * as categoryRepository from '../repositories/category.repository.js';
import Account from '../models/account.model.js';
import Category from '../models/category.model.js';
import Transaction from '../models/transaction.model.js';
import RecurringTransaction from '../models/recurringTransaction.model.js';

// processDue writes each occurrence in a multi-document transaction, which
// needs a replica set (see transfer.integration.test.ts).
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
  await Promise.all([
    Account.deleteMany({}),
    Category.deleteMany({}),
    Transaction.deleteMany({}),
    RecurringTransaction.deleteMany({}),
  ]);
});

const service = createRecurringTransactionService(recurringTransactionRepository, accountRepository, categoryRepository);

const setup = async (ruleOverrides: Record<string, unknown> = {}) => {
  const userId = new mongoose.Types.ObjectId();
  const account = await Account.create({ userId, name: 'Checking', type: 'checking', currency: 'PLN', startingBalance: 0 });
  const category = await Category.create({ userId, name: 'Rent', type: 'expense' });
  const rule = await RecurringTransaction.create({
    userId, name: 'Rent', categoryId: category._id, accountId: account._id, amount: 1500,
    frequency: 'monthly', nextDueDate: new Date('2026-01-31'), settled: true, ...ruleOverrides,
  });
  return { userId, account, category, rule };
};

const dates = async () =>
  (await Transaction.find().sort({ date: 1 })).map((t) => t.date.toISOString().slice(0, 10));

describe('recurringTransaction.service.processDue (integration, real MongoDB transactions)', () => {
  it('books every missed occurrence on its own due date, with the rule\'s settled flag, and advances nextDueDate', async () => {
    const { userId, account, category } = await setup({ isActive: false }); // only reuse its account/category
    // Created through the service, like the API does, so anchorDay is set.
    const rule = await service.create(userId, {
      name: 'Salary day', categoryId: category._id, accountId: account._id, amount: 1500,
      frequency: 'monthly', nextDueDate: '2026-01-31', settled: true,
    });
    expect(rule.anchorDay).toBe(31);

    const booked = await service.processDue(new Date('2026-04-15'));

    expect(booked).toBe(3);
    expect(await dates()).toEqual(['2026-01-31', '2026-02-28', '2026-03-31']);
    const transactions = await Transaction.find();
    expect(transactions.every((t) => t.settled === true && t.type === 'expense' && t.amount === 1500 && t.description === 'Salary day')).toBe(true);
    const updated = await RecurringTransaction.findById(rule._id);
    expect(updated!.nextDueDate.toISOString().slice(0, 10)).toBe('2026-04-30');
  });

  it('books nothing twice: a repeated run and two concurrent runs leave one transaction per occurrence', async () => {
    await setup();
    const now = new Date('2026-03-01');

    const [a, b] = await Promise.all([service.processDue(now), service.processDue(now)]);
    const c = await service.processDue(now);

    expect(a + b + c).toBe(2);
    expect(await dates()).toEqual(['2026-01-31', '2026-02-28']);
  });

  it('does nothing for a rule that is not due yet or is inactive', async () => {
    await setup({ nextDueDate: new Date('2026-05-01') });
    await setup({ isActive: false });

    expect(await service.processDue(new Date('2026-04-15'))).toBe(0);
    expect(await Transaction.countDocuments()).toBe(0);
  });

  it('deactivates a rule whose account was deleted, without blocking the other rules', async () => {
    const broken = await setup();
    await Account.updateOne({ _id: broken.account._id }, { $set: { isDeleted: true } });
    await setup();

    const booked = await service.processDue(new Date('2026-02-01'));

    expect(booked).toBe(1);
    expect(await Transaction.countDocuments({ accountId: broken.account._id })).toBe(0);
    expect((await RecurringTransaction.findById(broken.rule._id))!.isActive).toBe(false);
  });
});
