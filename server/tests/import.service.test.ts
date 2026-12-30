import { createImportService, decodeCsv, parseAmount, parseCsv, parseDate } from '../services/import.service.js';
import * as importRepository from '../repositories/import.repository.js';
import * as transactionRepository from '../repositories/transaction.repository.js';
import * as accountRepository from '../repositories/account.repository.js';
import * as categoryRepository from '../repositories/category.repository.js';
import type { MongooseSessionFactory } from '../types/common.js';

describe('parseCsv', () => {
  it('parses a comma-delimited CSV with English headers', () => {
    const csv = 'date,amount,description\n2026-01-01,100,Salary\n2026-01-02,-40.50,Groceries';

    const { rowCount, transactions, errors } = parseCsv(csv, 'PLN');

    expect(rowCount).toBe(2);
    expect(errors).toEqual([]);
    expect(transactions).toEqual([
      { rowNumber: 1, date: new Date('2026-01-01'), amount: 100, type: 'income', description: 'Salary', categoryId: null },
      { rowNumber: 2, date: new Date('2026-01-02'), amount: 40.5, type: 'expense', description: 'Groceries', categoryId: null },
    ]);
  });

  it('detects a semicolon delimiter from the header row', () => {
    const csv = 'data;kwota;opis\n2026-01-01;-15,50;Kawa';

    const { transactions } = parseCsv(csv, 'PLN');

    expect(transactions).toEqual([
      { rowNumber: 1, date: new Date('2026-01-01'), amount: 15.5, type: 'expense', description: 'Kawa', categoryId: null },
    ]);
  });

  it('records an error for a row missing date or amount instead of throwing', () => {
    const csv = 'date,amount,description\n,100,Missing date\n2026-01-01,,Missing amount';

    const { transactions, errors } = parseCsv(csv, 'PLN');

    expect(transactions).toEqual([]);
    expect(errors).toEqual([
      { rowNumber: 1, message: 'Missing date or amount' },
      { rowNumber: 2, message: 'Missing date or amount' },
    ]);
  });

  it('records an error for an invalid date or amount format', () => {
    const csv = 'date,amount\nnot-a-date,100\n2026-01-01,not-a-number';

    const { transactions, errors } = parseCsv(csv, 'PLN');

    expect(transactions).toEqual([]);
    expect(errors).toEqual([
      { rowNumber: 1, message: 'Invalid date or amount format' },
      { rowNumber: 2, message: 'Invalid date or amount format' },
    ]);
  });

  it('records an error for a zero amount', () => {
    const { transactions, errors } = parseCsv('date,amount\n2026-01-01,0,00', 'PLN');

    expect(transactions).toEqual([]);
    expect(errors).toEqual([{ rowNumber: 1, message: 'Amount is zero' }]);
  });

  it('rounds amounts to the account currency\'s minor unit (JPY has none)', () => {
    const { transactions, errors } = parseCsv('date,amount\n2026-01-01,-1234.5\n2026-01-02,0.4', 'JPY');

    expect(transactions.map((t) => t.amount)).toEqual([1235]);
    expect(errors).toEqual([{ rowNumber: 2, message: 'Amount is zero' }]);
  });

  it('skips fully blank rows without counting them as errors', () => {
    const csv = 'date,amount,description\n2026-01-01,100,ok\n,,\n';

    const { rowCount, transactions, errors } = parseCsv(csv, 'PLN');

    expect(rowCount).toBe(2);
    expect(transactions).toHaveLength(1);
    expect(errors).toEqual([]);
  });
});

describe('parseDate', () => {
  const day = (value: string) => parseDate(value)?.toISOString().slice(0, 10) ?? null;

  it('reads ISO and year-first dates as that calendar day', () => {
    expect(day('2026-02-01')).toBe('2026-02-01');
    expect(day('2026-02-01T23:30:00+01:00')).toBe('2026-02-01');
    expect(day('2026/02/01')).toBe('2026-02-01');
  });

  it('reads day-first dates the European way, never US month-first', () => {
    // new Date('01.02.2026') would give January 2 (and in local time)
    expect(day('01.02.2026')).toBe('2026-02-01');
    expect(day('1.2.2026')).toBe('2026-02-01');
    expect(day('31-01-2026')).toBe('2026-01-31');
    expect(day('31/01/2026')).toBe('2026-01-31');
  });

  it('returns midnight UTC, so the server\'s time zone never shifts the day', () => {
    expect(parseDate('01.02.2026')!.toISOString()).toBe('2026-02-01T00:00:00.000Z');
  });

  it('rejects impossible and unrecognized dates instead of rolling them over', () => {
    expect(parseDate('31.02.2026')).toBeNull();
    expect(parseDate('2026-13-01')).toBeNull();
    expect(parseDate('Feb 1 2026')).toBeNull();
    expect(parseDate('01.02.26')).toBeNull();
  });
});

describe('parseAmount', () => {
  it.each([
    ['1500', 1500],
    ['-75.5', -75.5],
    ['-15,50', -15.5],
    ['+20', 20],
    ['-1 234,56', -1234.56],
    ['1\u00a0234,56', 1234.56],
    ['\u221212,00', -12],
  ])('accepts %j as %d', (value, expected) => {
    expect(parseAmount(value)).toBe(expected);
  });

  it.each(['0x10', '1e3', '1.234,56', '1,234.56', '12 zł', 'abc', ''])('rejects %j', (value) => {
    expect(parseAmount(value)).toBeNull();
  });
});

describe('decodeCsv', () => {
  it('reads UTF-8 and drops a BOM', () => {
    expect(decodeCsv(Buffer.from('\ufeffopis\nżółć', 'utf-8'))).toBe('opis\nżółć');
  });

  it('falls back to Windows-1250 for files that are not valid UTF-8', () => {
    // "Opłata" in Windows-1250 (ł = 0xB3)
    expect(decodeCsv(Buffer.from([0x4f, 0x70, 0xb3, 0x61, 0x74, 0x61]))).toBe('Opłata');
  });
});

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
  ({ findById: jest.fn().mockResolvedValue({ _id: 'cat1' }) } as unknown as CategoryRepository);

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
