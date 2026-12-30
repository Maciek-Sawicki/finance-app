import mongoose from 'mongoose';
import { MongoMemoryReplSet } from 'mongodb-memory-server';
import { createImportService } from '../services/import.service.js';
import * as importRepository from '../repositories/import.repository.js';
import * as transactionRepository from '../repositories/transaction.repository.js';
import * as accountRepository from '../repositories/account.repository.js';
import * as categoryRepository from '../repositories/category.repository.js';
import Import from '../models/import.model.js';
import Transaction from '../models/transaction.model.js';
import Account from '../models/account.model.js';

// create() writes the Import record and the parsed transactions inside one
// multi-document transaction, which requires a replica set.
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
  await Promise.all([Import.deleteMany({}), Transaction.deleteMany({}), Account.deleteMany({})]);
});

const csvFile = (csv: string): Express.Multer.File =>
  ({ buffer: Buffer.from(csv), originalname: 'statement.csv' } as unknown as Express.Multer.File);

// create() now checks the account belongs to the caller before importing
// into it, so each test needs a real Account document behind its accountId.
const createAccount = (userId: mongoose.Types.ObjectId, accountId: mongoose.Types.ObjectId) =>
  Account.create({ _id: accountId, userId, name: 'Checking', type: 'checking', currency: 'USD', startingBalance: 0 });

describe('import.service (integration, real MongoDB transaction)', () => {
  it('persists importErrors under the schema field name, not the old "errors" typo', async () => {
    const userId = new mongoose.Types.ObjectId();
    const accountId = new mongoose.Types.ObjectId();
    await createAccount(userId, accountId);
    const service = createImportService(importRepository, transactionRepository, accountRepository, categoryRepository);
    const csv = 'date,amount,description\n2026-01-01,100,Salary\n,,Broken row';

    const result = await service.create(userId, { accountId, file: csvFile(csv) });

    expect(result!.importedCount).toBe(1);
    expect(result!.skippedCount).toBe(1);
    expect(result!.importErrors).toEqual([
      expect.objectContaining({ rowNumber: 2, message: 'Missing date or amount' }),
    ]);

    const stored = await Import.findById(result!._id).lean();
    expect(stored!.importErrors).toHaveLength(1);
  });

  it('links every inserted transaction to the created import via importId', async () => {
    const userId = new mongoose.Types.ObjectId();
    const accountId = new mongoose.Types.ObjectId();
    await createAccount(userId, accountId);
    const service = createImportService(importRepository, transactionRepository, accountRepository, categoryRepository);
    const csv = 'date,amount\n2026-01-01,100\n2026-01-02,-40';

    const result = await service.create(userId, { accountId, file: csvFile(csv) });

    const transactions = await Transaction.find({ importId: result!._id });
    expect(transactions).toHaveLength(2);
    expect(transactions.every((t) => t.userId.toString() === userId.toString())).toBe(true);
  });

  it('importing the same statement twice, or an overlapping one, adds each bank row only once', async () => {
    const userId = new mongoose.Types.ObjectId();
    const accountId = new mongoose.Types.ObjectId();
    await createAccount(userId, accountId);
    const service = createImportService(importRepository, transactionRepository, accountRepository, categoryRepository);
    const january = 'data;kwota;opis\n02.01.2026;-12,00;Kawa\n02.01.2026;-12,00;Kawa\n15.01.2026;3 000,00;Pensja';
    const overlap = 'data;kwota;opis\n15.01.2026;3 000,00;Pensja\n01.02.2026;-49,99;Abonament';

    const first = await service.create(userId, { accountId, file: csvFile(january) });
    const again = await service.create(userId, { accountId, file: csvFile(january) });
    const next = await service.create(userId, { accountId, file: csvFile(overlap) });

    expect([first!.importedCount, first!.duplicateCount]).toEqual([3, 0]);
    expect([again!.importedCount, again!.duplicateCount, again!.duplicateRows]).toEqual([0, 3, [1, 2, 3]]);
    expect([next!.importedCount, next!.duplicateCount, next!.duplicateRows]).toEqual([1, 1, [1]]);

    const stored = await Transaction.find({ accountId }).sort({ date: 1 });
    expect(stored.map((t) => [t.date.toISOString().slice(0, 10), t.type, t.amount])).toEqual([
      ['2026-01-02', 'expense', 12],
      ['2026-01-02', 'expense', 12],
      ['2026-01-15', 'income', 3000],
      ['2026-02-01', 'expense', 49.99],
    ]);

    // Statement rows are booked, so they count toward the balance.
    const balance = await transactionRepository.aggregateAccountBalance(userId, accountId);
    expect(balance!.incomeSettledMills - balance!.expenseSettledMills).toBe(3000000 - 24000 - 49990);
  });

  it('rolls back the Import record when writing the transactions fails', async () => {
    const userId = new mongoose.Types.ObjectId();
    const accountId = new mongoose.Types.ObjectId();
    await createAccount(userId, accountId);
    const failingTransactionRepository: typeof transactionRepository = {
      ...transactionRepository,
      createMany: jest.fn().mockRejectedValue(new Error('simulated write failure')) as unknown as typeof transactionRepository.createMany,
    };
    const service = createImportService(importRepository, failingTransactionRepository, accountRepository, categoryRepository);

    await expect(
      service.create(userId, { accountId, file: csvFile('date,amount\n2026-01-01,100') })
    ).rejects.toThrow('simulated write failure');

    expect(await Import.countDocuments()).toBe(0);
    expect(await Transaction.countDocuments()).toBe(0);
  });
});
