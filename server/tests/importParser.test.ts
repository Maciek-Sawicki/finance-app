import { decodeCsv, parseAmount, parseCsv, parseDate } from '../services/importParser.js';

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

  it('reads short years, a time after the date, and month-first when told to', () => {
    expect(day('01.02.26')).toBe('2026-02-01');
    expect(day('01.02.2026 14:30')).toBe('2026-02-01');
    expect(parseDate('01/02/2026', 'mdy')!.toISOString().slice(0, 10)).toBe('2026-01-02');
  });

  it('returns midnight UTC, so the server\'s time zone never shifts the day', () => {
    expect(parseDate('01.02.2026')!.toISOString()).toBe('2026-02-01T00:00:00.000Z');
  });

  it('rejects impossible and unrecognized dates instead of rolling them over', () => {
    expect(parseDate('31.02.2026')).toBeNull();
    expect(parseDate('2026-13-01')).toBeNull();
    expect(parseDate('Feb 1 2026')).toBeNull();
    expect(parseDate('1.2.6')).toBeNull();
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
    ['1.234,56', 1234.56],
    ['1,234.56', 1234.56],
    ["1'234.50", 1234.5],
    ['1.234.567', 1234567],
    ['-12,50 PLN', -12.5],
    ['12 zł', 12],
    ['-$3.20', -3.2],
    ['(12.50)', -12.5],
    ['12,50-', -12.5],
  ])('accepts %j as %d', (value, expected) => {
    expect(parseAmount(value)).toBe(expected);
  });

  it.each(['0x10', '1e3', '1.23,456.7', '12,34,56', '(12', '-5-', '5,', '01.12.2026', 'abc', ''])('rejects %j', (value) => {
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

describe('parseCsv on real-world layouts', () => {
  const read = (csv: string, currency = 'PLN') => {
    const { transactions, errors } = parseCsv(csv, currency);
    return { rows: transactions.map((t) => [t.date.toISOString().slice(0, 10), t.type === 'expense' ? -t.amount : t.amount, t.description]), errors };
  };

  it('finds the table under the lines a bank puts above it, and ignores the balance', () => {
    const csv = [
      'mBank S.A.;', '#Klient;Jan Kowalski', '#Za okres:;01.03.2026;31.03.2026', '',
      '#Data operacji;#Data księgowania;#Opis operacji;#Saldo po operacji;#Kwota;',
      '2026-03-05;2026-03-06;"ZAKUP  BLIK";1 000,00 PLN;-1 234,56 PLN;',
    ].join('\n');
    expect(read(csv)).toEqual({ rows: [['2026-03-05', -1234.56, 'ZAKUP BLIK']], errors: [] });
  });

  it('joins separate money-out and money-in columns', () => {
    const csv = 'Data transakcji,Odbiorca,Opis,Obciążenia,Uznania,Saldo\n05.03.2026,Sklep,Zakupy,"-20,00",,"80,00"\n06.03.2026,,Zwrot,"0,00","5,50","85,50"';
    expect(read(csv).rows).toEqual([['2026-03-05', -20, 'Sklep · Zakupy'], ['2026-03-06', 5.5, 'Zwrot']]);
  });

  it('recognizes month-first dates when a day above 12 gives them away', () => {
    expect(read('Date\tAmount\tDescription\n03/04/2026\t1,234\tA\n03/25/2026\t-1.50\tB', 'USD').rows)
      .toEqual([['2026-03-04', 1234, 'A'], ['2026-03-25', -1.5, 'B']]);
  });

  it('reads "1,234" as thousands when nothing in the file says otherwise, except in a 3-decimal currency', () => {
    const csv = 'date;amount\n2026-01-01;1,234';
    expect(read(csv, 'PLN').rows[0]![1]).toBe(1234);
    expect(read(csv, 'KWD').rows[0]![1]).toBe(1.234);
  });

  it('works out the columns of a file with no header', () => {
    const csv = '2026-03-05;12345;Czynsz za marzec;-900,00;100,00\n2026-03-06;12346;Pensja;5000,00;5100,00';
    expect(read(csv).rows).toEqual([['2026-03-05', -900, 'Czynsz za marzec'], ['2026-03-06', 5000, 'Pensja']]);
  });

  it('refuses rows in another currency instead of importing them 1:1', () => {
    const { rows, errors } = read('Date,Value date,Amount,Currency\n2026-01-01,2026-01-02,-5,EUR\n2026-01-01,2026-01-02,-6,PLN');
    expect(rows).toHaveLength(1);
    expect(errors).toEqual([{ rowNumber: 1, message: 'Amount is in EUR, the account is in PLN' }]);
  });
});
