import Papa from "papaparse";
import { currencyDigits, roundMoney } from "../libs/utils/money.js";

// Reads bank statements in whatever CSV layout the bank exports, kept apart
// from the import service so it can be unit-tested without a database. The
// layout (separator, header row, columns, date order, decimal mark) is worked
// out from the file itself; the columns can be corrected by the user.

export type DateOrder = "dmy" | "mdy";

/** Which column (by index) holds what. Money is in `amount`, or split into `outflow` and `inflow`. */
export interface ColumnMapping {
  date: number | null;
  amount: number | null;
  outflow: number | null;
  inflow: number | null;
  description: number[];
  currency: number | null;
  dateOrder: DateOrder;
  /** The bank writes spending as positive amounts, as many card statements do. */
  invert: boolean;
}

export interface ParsedTransaction {
  rowNumber: number;
  date: Date;
  amount: number;
  type: "income" | "expense";
  description: string;
  categoryId: null;
}

interface ParseRowError {
  rowNumber: number;
  message: string;
}

interface ParseCsvResult {
  columns: { name: string; sample: string }[];
  mapping: ColumnMapping;
  rowCount: number;
  transactions: ParsedTransaction[];
  errors: ParseRowError[];
}

// Bank exports are often Windows-1250 (Polish banks), not UTF-8. Decoding
// those as UTF-8 turns every "ą"/"ł" into U+FFFD, so a file that isn't valid
// UTF-8 is read as Windows-1250 instead. A BOM is dropped either way, and
// marks the UTF-16 that Excel's "Unicode text" uses.
export const decodeCsv = (buffer: Buffer): string => {
  if (buffer[0] === 0xff && buffer[1] === 0xfe) return new TextDecoder("utf-16le").decode(buffer);
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(buffer);
  } catch {
    return new TextDecoder("windows-1250").decode(buffer);
  }
};

const toUtcDay = (year: number, month: number, day: number): Date | null => {
  const date = new Date(Date.UTC(year, month - 1, day));
  // Date.UTC rolls 31.02 over into March - reject instead of guessing.
  return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day ? date : null;
};

const YEAR_LAST = /^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4}|\d{2})(?:[T ,].*)?$/;

// Explicit formats only, never new Date(string): that reads "01.02.2026"
// US-style as January 2 in the server's local time zone, silently booking a
// 1 February transaction on 1 January. Accepted: year-first "2026-02-01" and
// year-last "01.02.2026" or "01/02/26", whose order is `order`; a time part
// after the date is ignored. Result is the day at UTC midnight, like dates
// entered in the app.
export const parseDate = (value: string, order: DateOrder = "dmy"): Date | null => {
  const ymd = /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})(?:[T ].*)?$/.exec(value);
  if (ymd) return toUtcDay(Number(ymd[1]), Number(ymd[2]), Number(ymd[3]));
  const match = YEAR_LAST.exec(value);
  if (!match) return null;
  const [first, second, year] = [Number(match[1]), Number(match[2]), Number(match[3])];
  const fullYear = year < 100 ? 2000 + year : year;
  return order === "mdy" ? toUtcDay(fullYear, first, second) : toUtcDay(fullYear, second, first);
};

// Day-first unless some date in the file can only be month-first.
const detectDateOrder = (values: string[]): DateOrder => {
  const parts = values.map((v) => YEAR_LAST.exec(v)).filter((m) => m !== null);
  const dayFirst = parts.some((m) => Number(m[1]) > 12);
  return !dayFirst && parts.some((m) => Number(m[2]) > 12) ? "mdy" : "dmy";
};

const CURRENCY = /^([+-]?)(?:[A-Z]{3}|zł|[€$£])|(?:[A-Z]{3}|zł|[€$£])$/i;

// Without spaces, apostrophes and the currency: "1 234,56 PLN" -> "1234,56".
const compactAmount = (value: string): string =>
  value.replace(/[\s'’]/g, "").replace(/\u2212/g, "-").replace(CURRENCY, "$1"); // \s includes non-breaking spaces

type DecimalMark = "," | ".";

// "1,234" can be one thousand or one and a bit: the only ambiguous shape.
const AMBIGUOUS = /^\(?[+-]?\d{1,3}([.,])\d{3}[)-]?$/;

// "-1 234,56", "1.234,56", "1,234.56", "$12.00", "12,50-", "(12.50)". The last
// separator is the decimal mark, except in the ambiguous shape, where `decimal`
// (from the rest of the file) decides. Anything else Number() would happily
// accept ("0x10", "1e3") is rejected rather than imported as a wrong amount.
export const parseAmount = (value: string, decimal?: DecimalMark): number | null => {
  const compact = compactAmount(value);
  const match = /^(\(|[+-])?(\d[\d.,]*)(\)|-)?$/.exec(compact);
  if (!match) return null;
  const [, before, digits = "", after] = match;
  if ((before === "(") !== (after === ")") || (before && after === "-")) return null;

  const separators = digits.match(/[.,]/g) ?? [];
  let mark = separators.at(-1) as DecimalMark | undefined;
  const repeated = separators.length > 1 && separators.every((s) => s === mark);
  if (repeated || (decimal && decimal !== mark && AMBIGUOUS.test(digits))) mark = undefined; // only thousands
  const [whole = "", fraction] = mark ? [digits.slice(0, digits.lastIndexOf(mark)), digits.slice(digits.lastIndexOf(mark) + 1)] : [digits];
  if (!/^(\d+|\d{1,3}(\.\d{3})+|\d{1,3}(,\d{3})+)$/.test(whole) || fraction === "") return null;

  const amount = Number(`${whole.replace(/[.,]/g, "")}.${fraction ?? 0}`);
  return before === "(" || before === "-" || after === "-" ? -amount : amount;
};

// The decimal mark the unambiguous amounts use. If there are none, three
// digits after the separator are thousands, unless the currency has three.
const detectDecimal = (values: string[], currency: string): DecimalMark | undefined => {
  let fallback: DecimalMark | undefined;
  for (const value of values) {
    const compact = compactAmount(value);
    const separators = compact.match(/[.,]/g);
    if (!separators) continue;
    const last = separators.at(-1) as DecimalMark;
    const other = last === "," ? "." : ",";
    if (AMBIGUOUS.test(compact)) fallback ??= currencyDigits(currency) === 3 ? last : other;
    else if (parseAmount(value) !== null) return separators.length > 1 && !separators.includes(other) ? other : last;
  }
  return fallback;
};

const HEADERS = {
  date: /\b(data|date|datum)\b/,
  amount: /^(?!.*\b(data|date)\b).*\b(kwota|amount|betrag|wartość|value|suma)/, // not "Value date"
  outflow: /obciąż|wydatk|wypłat|\bdebit|withdraw|(paid|money) out/,
  inflow: /uznani|wpływ|wpłat|\bcredit|deposit|(paid|money) in/,
  description: /\bopis|tytuł|szczegóły|kontrahent|odbiorc|nadawc|description|details|payee|merchant|\bmemo\b|^(title|name)$/,
  currency: /^(waluta|currency)\b/,
} as const;

const cleanCell = (value: unknown): string => String(value ?? "").trim().replace(/"/g, "");

const mapHeader = (cells: string[], dateOrder: DateOrder = "dmy"): ColumnMapping => {
  const names = cells.map((c) => c.toLowerCase().replace(/^#/, "").trim());
  const find = (pattern: RegExp, ...taken: (number | null)[]) => {
    const index = names.findIndex((name, i) => pattern.test(name) && !/saldo|balance/.test(name) && !taken.includes(i));
    return index === -1 ? null : index;
  };
  const date = find(HEADERS.date);
  const amount = find(HEADERS.amount, date);
  const outflow = amount === null ? find(HEADERS.outflow, date) : null;
  const inflow = amount === null ? find(HEADERS.inflow, date, outflow) : null;
  const used = [date, amount, outflow, inflow];
  return {
    date, amount, outflow, inflow, dateOrder, invert: false,
    currency: find(HEADERS.currency, ...used),
    description: names.flatMap((name, i) => (HEADERS.description.test(name) && !used.includes(i) ? [i] : [])),
  };
};

const hasAmount = (m: ColumnMapping) => m.amount !== null || m.outflow !== null || m.inflow !== null;
export const isComplete = (mapping: ColumnMapping): boolean => mapping.date !== null && hasAmount(mapping);

// For a file whose headers say nothing, or that has none: the first column of
// dates, the first of money, and the longest text.
const mapByContent = (rows: string[][]): { headerRow: number; mapping: ColumnMapping; score: number } => {
  const width = Math.max(0, ...rows.map((r) => r.length));
  const indexes = Array.from({ length: width }, (_, i) => i);
  const isDate = (v = "") => parseDate(v) !== null || parseDate(v, "mdy") !== null;
  const isMoney = (v = "") => parseAmount(v) !== null && /[.,-]/.test(v);
  const best = (score: (column: number) => number, ...taken: (number | null)[]) => {
    const scores = indexes.map((i) => (taken.includes(i) ? 0 : score(i)));
    const max = Math.max(0, ...scores);
    return max > 0 ? scores.indexOf(max) : null;
  };
  const date = best((i) => rows.filter((r) => isDate(r[i])).length);
  const amount = best((i) => rows.filter((r) => isMoney(r[i])).length, date);
  const data = date === null || amount === null ? [] : rows.filter((r) => isDate(r[date]) && isMoney(r[amount]));
  const text = best((i) => data.reduce((sum, r) => sum + (r[i]?.replace(/[\d\s]/g, "").length ?? 0), 0), date, amount);

  const first = data[0] ? rows.indexOf(data[0]) : 0;
  return {
    headerRow: data[0] ? first - 1 : 0, // -1: the data starts at the very top
    score: data.length,
    mapping: { ...mapHeader([]), date, amount, description: text === null ? [] : [text] },
  };
};

const SNIFF_ROWS = 100; // banks put up to a few dozen lines above the table

const toRows = (text: string, delimiter: string, preview = 0): string[][] =>
  Papa.parse<string[]>(text, { delimiter, preview, skipEmptyLines: true }).data.map((row) => row.map(cleanCell));

// The separator and header row, and the columns they suggest. A row naming
// both a date and an amount is the header, wherever it is.
const detectLayout = (text: string) => {
  const candidates = [";", ",", "\t", "|"].map((delimiter) => ({ delimiter, rows: toRows(text, delimiter, SNIFF_ROWS) }));

  const named = candidates
    .map(({ delimiter, rows }) => {
      const headerRow = rows.findIndex((row) => isComplete(mapHeader(row)));
      return { delimiter, headerRow, width: rows[headerRow]?.length ?? 0, mapping: mapHeader(rows[headerRow] ?? []) };
    })
    .sort((a, b) => b.width - a.width)[0]!;
  if (named.headerRow !== -1) return named;

  return candidates
    .map(({ delimiter, rows }) => ({ delimiter, ...mapByContent(rows), width: Math.max(0, ...rows.map((r) => r.length)) }))
    .sort((a, b) => b.score - a.score || b.width - a.width)[0]!;
};

// Pure - no I/O - so it's testable without a database.
// `currency` is the target account's: amounts are rounded to its minor unit.
// `chosen` replaces the detected columns with the user's.
export const parseCsv = (csvText: string, currency: string, chosen?: ColumnMapping): ParseCsvResult => {
  const { delimiter, headerRow, mapping: detected } = detectLayout(csvText);
  const all = toRows(csvText, delimiter);
  const header = all[headerRow] ?? []; // none at -1, or in an empty file
  const rows = all.slice(headerRow + 1);
  const cell = (row: string[], column: number | null) => (column === null ? "" : (row[column] ?? ""));

  const mapping = chosen ?? { ...detected, dateOrder: detectDateOrder(rows.map((r) => cell(r, detected.date))) };
  const decimal = detectDecimal(
    rows.flatMap((r) => [mapping.amount, mapping.outflow, mapping.inflow].map((c) => cell(r, c))), currency
  );

  const sampleRows = rows.slice(0, SNIFF_ROWS);
  const width = Math.max(header.length, ...sampleRows.map((r) => r.length));
  const columns = Array.from({ length: width }, (_, i) => ({
    name: header[i]?.replace(/^#/, "") || `Column ${i + 1}`,
    sample: sampleRows.find((r) => r[i])?.[i] ?? "",
  }));

  const transactions: ParsedTransaction[] = [];
  const errors: ParseRowError[] = [];

  rows.forEach((row, index) => {
    if (row.every((v) => v === "")) return;
    const rowNumber = index + 1;
    const fail = (message: string) => errors.push({ rowNumber, message });

    // Split columns often hold 0.00 on the side that doesn't apply.
    const isOutflow = mapping.amount === null && Math.abs(parseAmount(cell(row, mapping.outflow), decimal) ?? 0) > 0;
    const amountStr = cell(row, mapping.amount ?? (isOutflow ? mapping.outflow : mapping.inflow)) || cell(row, mapping.outflow);
    const dateStr = cell(row, mapping.date);
    if (!dateStr || !amountStr) return fail("Missing date or amount");

    const date = parseDate(dateStr, mapping.dateOrder);
    const value = parseAmount(amountStr, decimal);
    if (!date || value === null) return fail("Invalid date or amount format");

    // A statement of several currencies must not land on one account 1:1.
    const code = /^[A-Z]{3}$/.exec(cell(row, mapping.currency))?.[0] ?? /[A-Z]{3}$/.exec(amountStr)?.[0];
    if (code && code !== currency) return fail(`Amount is in ${code}, the account is in ${currency}`);

    const amount = roundMoney(Math.abs(value), currency);
    if (amount === 0) return fail("Amount is zero");

    const signed = mapping.amount !== null ? (mapping.invert ? -value : value) : isOutflow ? -Math.abs(value) : Math.abs(value);
    transactions.push({
      rowNumber,
      date,
      amount,
      type: signed < 0 ? "expense" : "income",
      description: [...new Set(mapping.description.map((c) => cell(row, c).replace(/\s+/g, " ")).filter(Boolean))].join(" · "),
      categoryId: null,
    });
  });

  return { columns, mapping, rowCount: rows.length, transactions, errors };
};
