// Money invariant (see docs/architecture.md, "Money"):
//  1. Every amount is rounded to its currency's minor unit before it is
//     stored: whole yen (JPY), cents/grosze (USD, PLN), fils (KWD, 3 places).
//  2. Every total is computed by adding integers, never fractional numbers.
//     The integer unit is the mill, a thousandth of a major unit, the same for
//     every currency: any amount with at most 3 decimal places is a whole
//     number of mills, so aggregations don't need to know the currency.
//     Integers are exact in a JS number up to 2^53 (~9 trillion major units),
//     so sums never drift, at any scale.
//  3. Converting currencies is the only operation that creates fractions of
//     a minor unit. Each converted item is rounded to the target currency
//     first, then the mills are added up, so a total always equals the sum of
//     its displayed parts.
// Amounts stay plain numbers in major units (12.34) in the database and the
// API. Mills exist only inside the arithmetic.

const MILLS_PER_UNIT = 1000;
const MAX_DIGITS = 3; // what mills can represent exactly

// Rounds |amount| * 10^digits half away from zero. toPrecision(15) drops
// binary noise first: 1.005 * 100 is 100.49999999999999 in floating point,
// but the decimal value is a half, so it has to become 101 (and 2.675 -> 268).
const scaleAndRound = (amount: number, digits: number): number =>
  Math.sign(amount) * Math.round(Number((Math.abs(amount) * 10 ** digits).toPrecision(15))) || 0; // `|| 0` turns -0 into 0

const digitsCache = new Map<string, number>();

// Decimal places of a currency's minor unit, from the runtime's CLDR data
// (JPY 0, USD 2, KWD 3). Capped at 3; the rare 4-place units (CLF) round to 3.
// An unknown or malformed code falls back to 2.
export const currencyDigits = (currency: string): number => {
  let digits = digitsCache.get(currency);
  if (digits === undefined) {
    try {
      digits = new Intl.NumberFormat("en", { style: "currency", currency }).resolvedOptions().maximumFractionDigits ?? 2;
    } catch {
      digits = 2;
    }
    digits = Math.min(digits, MAX_DIGITS);
    digitsCache.set(currency, digits);
  }
  return digits;
};

// Amount in major units -> integer mills. Exact for any stored amount.
export const toMills = (amount: number): number => scaleAndRound(amount, MAX_DIGITS);

export const fromMills = (mills: number): number => mills / MILLS_PER_UNIT;

// Rounds to the currency's minor unit, half away from zero.
export const roundMoney = (amount: number, currency: string): number => {
  const digits = currencyDigits(currency);
  return scaleAndRound(amount, digits) / 10 ** digits;
};

export const sumMills = (mills: number[]): number => mills.reduce((sum, m) => sum + m, 0);

export const sumMoney = (amounts: number[]): number => fromMills(sumMills(amounts.map(toMills)));
