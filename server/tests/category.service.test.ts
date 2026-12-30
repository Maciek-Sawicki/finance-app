import mongoose from 'mongoose';
import { MongoMemoryReplSet } from 'mongodb-memory-server';
import { createCategoryService } from '../services/category.service.js';
import * as categoryRepository from '../repositories/category.repository.js';
import * as transactionRepository from '../repositories/transaction.repository.js';
import Category from '../models/category.model.js';
import Transaction from '../models/transaction.model.js';

// remove() runs in a multi-document transaction, which needs a replica set.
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
  await Promise.all([Category.deleteMany({}), Transaction.deleteMany({})]);
});

const service = createCategoryService(categoryRepository, transactionRepository);

const tx = (userId: mongoose.Types.ObjectId, categoryId: mongoose.Types.ObjectId) =>
  Transaction.create({ userId, accountId: new mongoose.Types.ObjectId(), categoryId, type: 'expense', amount: 10, settled: true });

describe('category.service.remove (integration)', () => {
  it('soft-deletes the category and leaves only its own transactions uncategorized', async () => {
    const userId = new mongoose.Types.ObjectId();
    const [food, rent] = await Promise.all([
      Category.create({ userId, name: 'Food', type: 'expense' }),
      Category.create({ userId, name: 'Rent', type: 'expense' }),
    ]);
    const [a, b, other] = await Promise.all([tx(userId, food._id), tx(userId, food._id), tx(userId, rent._id)]);

    expect(await service.remove(userId, food._id)).toBe(true);

    expect(await Category.findById(food._id)).toBeNull(); // hidden by soft delete
    expect(await Category.countDocuments({ _id: food._id, isDeleted: true })).toBe(1);
    for (const t of [a, b]) expect((await Transaction.findById(t._id))!.categoryId).toBeNull();
    expect((await Transaction.findById(other._id))!.categoryId!.toString()).toBe(rent._id.toString());

    // Uncategorized transactions still count in the balance and show up as "Uncategorized" in the breakdown.
    const breakdown = await transactionRepository.aggregateCategoryTotalsByPeriod(userId, 'expense', '%Y');
    expect(breakdown.map((r) => [r._id.categoryId?.toString() ?? null, r.totalMills]).sort()).toEqual(
      [[null, 20000], [rent._id.toString(), 10000]].sort()
    );
  });

  it('touches nothing when the category belongs to someone else', async () => {
    const owner = new mongoose.Types.ObjectId();
    const food = await Category.create({ userId: owner, name: 'Food', type: 'expense' });
    const t = await tx(owner, food._id);

    expect(await service.remove(new mongoose.Types.ObjectId(), food._id)).toBe(false);

    expect(await Category.findById(food._id)).not.toBeNull();
    expect((await Transaction.findById(t._id))!.categoryId!.toString()).toBe(food._id.toString());
  });
});
