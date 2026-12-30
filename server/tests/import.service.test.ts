import { createImportService } from '../services/import.service.js';
import * as importRepository from '../repositories/import.repository.js';
import * as transactionRepository from '../repositories/transaction.repository.js';
import * as accountRepository from '../repositories/account.repository.js';
import * as categoryRepository from '../repositories/category.repository.js';
import type { MongooseSessionFactory } from '../types/common.js';

type ImportRepository = jest.Mocked<typeof importRepository>;
type TransactionRepository = jest.Mocked<typeof transactionRepository>;
type AccountRepository = jest.Mocked<typeof accountRepository>;
type CategoryRepository = jest.Mocked<typeof categoryRepository>;
type ImportDoc = Awaited<ReturnType<typeof importRepository.findById>>;
type TransactionDoc = Awaited<ReturnType<typeof transactionRepository.createMany>>[number];

const createFakeImportRepository = (): ImportRepository =>
  ({
    create: jest.fn(),
    findByUser: jest.fn(),
    findById: jest.fn(),
    deleteById: jest.fn(),
  } as unknown as ImportRepository);

const createFakeTransactionRepository = (): TransactionRepository =>
  ({
    createMany: jest.fn(),
    findForDuplicateCheck: jest.fn().mockResolvedValue([]),
    findCategorized: jest.fn().mockResolvedValue([]),
    findByImport: jest.fn(),
    updateById: jest.fn(),
    bulkUpdateCategories: jest.fn(),
    deleteByImport: jest.fn(),
  } as unknown as TransactionRepository);

const createFakeMongoose = (): MongooseSessionFactory =>
  ({
    startSession: jest.fn().mockResolvedValue({
      withTransaction: jest.fn((fn: () => unknown) => fn()),
      endSession: jest.fn(),
    }),
  } as unknown as MongooseSessionFactory);

// Ownership checks default to "found" so existing tests don't each need
// their own account/category stub.
const createFakeAccountRepository = (): AccountRepository =>
  ({ findById: jest.fn().mockResolvedValue({ _id: 'acc1' }) } as unknown as AccountRepository);

const createFakeCategoryRepository = (): CategoryRepository =>
  ({
    findById: jest.fn().mockResolvedValue({ _id: 'cat1' }),
    findByUser: jest.fn().mockResolvedValue([{ _id: 'cat1', type: 'expense' }]),
  } as unknown as CategoryRepository);

const createService = (
  importRepo: ImportRepository,
  transactionRepo: TransactionRepository,
  mongooseInstance: MongooseSessionFactory = createFakeMongoose()
) => createImportService(importRepo, transactionRepo, createFakeAccountRepository(), createFakeCategoryRepository(), mongooseInstance);

// Only the two fields the service actually reads (buffer, originalname) are
// faked - real Express.Multer.File has many more (fieldname, mimetype...).
const fakeFile = (buffer: Buffer, originalname: string): Express.Multer.File =>
  ({ buffer, originalname } as unknown as Express.Multer.File);

describe('import.service', () => {
  describe('create', () => {
    it('rejects when accountId is missing', async () => {
      const service = createService(createFakeImportRepository(), createFakeTransactionRepository(), createFakeMongoose());

      await expect(service.create('user1', { file: fakeFile(Buffer.from(''), 'a.csv') }))
        .rejects.toMatchObject({ status: 400 });
    });

    it('rejects when no file was uploaded', async () => {
      const service = createService(createFakeImportRepository(), createFakeTransactionRepository(), createFakeMongoose());

      await expect(service.create('user1', { accountId: 'acc1' })).rejects.toMatchObject({ status: 400 });
    });

    it('rejects with 404 when the account does not belong to the user', async () => {
      const accountRepo = createFakeAccountRepository();
      accountRepo.findById.mockResolvedValue(null);
      const service = createImportService(
        createFakeImportRepository(), createFakeTransactionRepository(), accountRepo, createFakeCategoryRepository(), createFakeMongoose()
      );

      await expect(
        service.create('user1', { accountId: 'not-mine', file: fakeFile(Buffer.from('date,amount\n2026-01-01,1'), 'a.csv') })
      ).rejects.toMatchObject({ status: 404 });
    });

    it('writes the Import record and parsed transactions inside the same session', async () => {
      const importRepository = createFakeImportRepository();
      const transactionRepository = createFakeTransactionRepository();
      const mongooseInstance = createFakeMongoose();
      importRepository.findById.mockResolvedValue({ status: 'completed' } as unknown as ImportDoc);
      const csv = 'date,amount,description\n2026-01-01,100,Salary\nbad-row,x';

      const service = createService(importRepository, transactionRepository, mongooseInstance);
      await service.create('user1', {
        accountId: 'acc1',
        file: fakeFile(Buffer.from(csv), 'a.csv'),
      });

      expect(importRepository.create).toHaveBeenCalledTimes(1);
      const [importData, importOpts] = importRepository.create.mock.calls[0]!;
      expect(importData).toMatchObject({
        userId: 'user1', accountId: 'acc1', fileName: 'a.csv',
        status: 'completed', rowCount: 2, importedCount: 1, skippedCount: 1,
      });
      expect(importData.importErrors).toEqual([{ rowNumber: 2, message: 'Invalid date or amount format' }]);

      expect(transactionRepository.createMany).toHaveBeenCalledTimes(1);
      const [txs, txOpts] = transactionRepository.createMany.mock.calls[0]!;
      expect(txs).toHaveLength(1);
      expect(txs[0]).toMatchObject({ userId: 'user1', accountId: 'acc1', amount: 100, type: 'income', settled: true });
      expect(txs[0]).not.toHaveProperty('rowNumber');
      expect(txOpts!.session).toBe(importOpts!.session);
    });

    it('skips rows the account already has (same day, type, amount) and reports them', async () => {
      const importRepository = createFakeImportRepository();
      const transactionRepository = createFakeTransactionRepository();
      transactionRepository.findForDuplicateCheck.mockResolvedValue([
        { date: new Date('2026-01-02T00:00:00Z'), type: 'expense', amount: 12 },
      ] as unknown as Awaited<ReturnType<typeof transactionRepository.findForDuplicateCheck>>);
      const csv = [
        'date,amount,description',
        '2026-01-02,-12,Coffee', // matches the existing one
        '2026-01-02,-12,Coffee', // a second identical coffee - only one exists, so this one is new
        '2026-01-02,12,Refund', // same amount but income - not a duplicate
      ].join('\n');
      const service = createService(importRepository, transactionRepository);

      await service.create('user1', { accountId: 'acc1', file: fakeFile(Buffer.from(csv), 'a.csv') });

      expect(transactionRepository.findForDuplicateCheck).toHaveBeenCalledWith(
        'user1', 'acc1', new Date('2026-01-02T00:00:00Z'), new Date('2026-01-03T00:00:00Z')
      );
      const [importData] = importRepository.create.mock.calls[0]!;
      expect(importData).toMatchObject({ importedCount: 2, duplicateCount: 1, duplicateRows: [1] });
      const [txs] = transactionRepository.createMany.mock.calls[0]!;
      expect(txs.map((t) => [t.type, t.amount])).toEqual([['expense', 12], ['income', 12]]);
    });

    it('previews what create would import, without writing', async () => {
      const importRepository = createFakeImportRepository();
      const transactionRepository = createFakeTransactionRepository();
      const service = createService(importRepository, transactionRepository);
      const file = fakeFile(Buffer.from('when,out,note\n03/25/2026,12.50,Coffee\nx,1,Bad'), 'a.csv');
      const mapping = JSON.stringify({ date: 0, amount: 1, description: [2, 'x'], dateOrder: 'mdy', invert: true });

      expect(await service.preview('user1', { accountId: 'acc1', file, mapping })).toMatchObject({
        columns: [{ name: 'when', sample: '03/25/2026' }, { name: 'out' }, { name: 'note' }],
        newCount: 1, duplicateCount: 0, errorCount: 1,
        rows: [{ rowNumber: 1, date: new Date('2026-03-25'), amount: 12.5, type: 'expense', description: 'Coffee', duplicate: false }],
      });
      expect(importRepository.create).not.toHaveBeenCalled();
    });

    it('gives new rows the category similar transactions have, unless it no longer exists', async () => {
      const transactionRepository = createFakeTransactionRepository();
      transactionRepository.findCategorized.mockResolvedValue([
        { type: 'expense', description: 'Coffee 12', categoryId: 'cat1' },
        { type: 'expense', description: 'Cinema', categoryId: 'deleted' },
      ] as unknown as Awaited<ReturnType<typeof transactionRepository.findCategorized>>);
      const service = createService(createFakeImportRepository(), transactionRepository);
      const file = fakeFile(Buffer.from('date,amount,description\n2026-01-01,-1,COFFEE 13\n2026-01-01,-2,Cinema'), 'a.csv');

      expect(await service.preview('user1', { accountId: 'acc1', file })).toMatchObject({
        categorizedCount: 1, rows: [{ categoryId: 'cat1' }, { categoryId: null }],
      });
      await service.create('user1', { accountId: 'acc1', file });
      expect(transactionRepository.createMany.mock.calls[0]![0].map((t) => t.categoryId)).toEqual(['cat1', null]);
    });

    it.each([
      ['unknown columns', 'a,b\nx,y', undefined],
      ['a broken mapping', 'date,amount\n2026-01-01,1', '{oops'],
      ['an empty file', '', undefined],
      ['a blank file', '\n\n', undefined],
      ['an Excel file', 'PK\x03\x04...', undefined],
    ])('rejects %s with 400', async (_name, content, mapping) => {
      const importRepository = createFakeImportRepository();
      const service = createService(importRepository, createFakeTransactionRepository());

      await expect(service.create('user1', { accountId: 'acc1', file: fakeFile(Buffer.from(content), 'a'), mapping }))
        .rejects.toMatchObject({ status: 400 });
      expect(importRepository.create).not.toHaveBeenCalled();
    });

    it('does not call createMany when every row failed to parse', async () => {
      const importRepository = createFakeImportRepository();
      const transactionRepository = createFakeTransactionRepository();
      importRepository.findById.mockResolvedValue({ status: 'completed' } as unknown as ImportDoc);
      const service = createService(importRepository, transactionRepository, createFakeMongoose());

      await service.create('user1', {
        accountId: 'acc1',
        file: fakeFile(Buffer.from('date,amount\n,'), 'a.csv'),
      });

      expect(transactionRepository.createMany).not.toHaveBeenCalled();
    });

    it('always ends the session, even when the transaction fails', async () => {
      const importRepository = createFakeImportRepository();
      const transactionRepository = createFakeTransactionRepository();
      const endSession = jest.fn();
      const mongooseInstance = {
        startSession: jest.fn().mockResolvedValue({
          withTransaction: jest.fn().mockRejectedValue(new Error('boom')),
          endSession,
        }),
      } as unknown as MongooseSessionFactory;
      const service = createService(importRepository, transactionRepository, mongooseInstance);

      await expect(
        service.create('user1', { accountId: 'acc1', file: fakeFile(Buffer.from('date,amount\n2026-01-01,1'), 'a.csv') })
      ).rejects.toThrow('boom');

      expect(endSession).toHaveBeenCalledTimes(1);
    });
  });

  describe('getTransactions', () => {
    it('rejects when the import does not belong to the user', async () => {
      const importRepository = createFakeImportRepository();
      importRepository.findById.mockResolvedValue(null);
      const service = createService(importRepository, createFakeTransactionRepository(), createFakeMongoose());

      await expect(service.getTransactions('user1', 'import1')).rejects.toMatchObject({ status: 404 });
    });

    it('returns the transactions once ownership is confirmed', async () => {
      const importRepository = createFakeImportRepository();
      const transactionRepository = createFakeTransactionRepository();
      importRepository.findById.mockResolvedValue({ _id: 'import1' } as unknown as ImportDoc);
      transactionRepository.findByImport.mockResolvedValue([{ _id: 'tx1' }] as unknown as TransactionDoc[]);
      const service = createService(importRepository, transactionRepository, createFakeMongoose());

      const result = await service.getTransactions('user1', 'import1');

      expect(transactionRepository.findByImport).toHaveBeenCalledWith('user1', 'import1');
      expect(result).toEqual([{ _id: 'tx1' }]);
    });
  });

  describe('updateTransactionCategory', () => {
    it('rejects when categoryId is missing', async () => {
      const service = createService(createFakeImportRepository(), createFakeTransactionRepository(), createFakeMongoose());

      await expect(service.updateTransactionCategory('user1', 'tx1', undefined)).rejects.toMatchObject({ status: 400 });
    });

    it('rejects when the transaction does not belong to the user', async () => {
      const transactionRepository = createFakeTransactionRepository();
      transactionRepository.updateById.mockResolvedValue(null);
      const service = createService(createFakeImportRepository(), transactionRepository, createFakeMongoose());

      await expect(service.updateTransactionCategory('user1', 'tx1', 'cat1')).rejects.toMatchObject({ status: 404 });
    });

    it('rejects with 404 when the category does not belong to the user', async () => {
      const categoryRepo = createFakeCategoryRepository();
      categoryRepo.findById.mockResolvedValue(null);
      const service = createImportService(
        createFakeImportRepository(), createFakeTransactionRepository(), createFakeAccountRepository(), categoryRepo, createFakeMongoose()
      );

      await expect(service.updateTransactionCategory('user1', 'tx1', 'not-mine')).rejects.toMatchObject({ status: 404 });
    });
  });

  describe('batchUpdateTransactionCategories', () => {
    it('rejects with 404 if any categoryId in the batch does not belong to the user', async () => {
      const categoryRepo = createFakeCategoryRepository();
      categoryRepo.findById.mockResolvedValue(null);
      const transactionRepository = createFakeTransactionRepository();
      const service = createImportService(
        createFakeImportRepository(), transactionRepository, createFakeAccountRepository(), categoryRepo, createFakeMongoose()
      );

      await expect(
        service.batchUpdateTransactionCategories('user1', 'import1', [{ transactionId: 'tx1', categoryId: 'not-mine' }])
      ).rejects.toMatchObject({ status: 404 });
      expect(transactionRepository.bulkUpdateCategories).not.toHaveBeenCalled();
    });

    it('rejects an empty updates array', async () => {
      const service = createService(createFakeImportRepository(), createFakeTransactionRepository(), createFakeMongoose());

      await expect(service.batchUpdateTransactionCategories('user1', 'import1', [])).rejects.toMatchObject({ status: 400 });
    });
  });

  describe('remove', () => {
    it('rejects when the import does not belong to the user', async () => {
      const importRepository = createFakeImportRepository();
      importRepository.findById.mockResolvedValue(null);
      const service = createService(importRepository, createFakeTransactionRepository(), createFakeMongoose());

      await expect(service.remove('user1', 'missing')).rejects.toMatchObject({ status: 404 });
    });

    it('deletes transactions before deleting the import record', async () => {
      const importRepository = createFakeImportRepository();
      const transactionRepository = createFakeTransactionRepository();
      importRepository.findById.mockResolvedValue({ _id: 'import1' } as unknown as ImportDoc);
      const service = createService(importRepository, transactionRepository, createFakeMongoose());

      await service.remove('user1', 'import1');

      expect(transactionRepository.deleteByImport).toHaveBeenCalledWith('user1', 'import1');
      expect(importRepository.deleteById).toHaveBeenCalledWith('user1', 'import1');
    });
  });
});
