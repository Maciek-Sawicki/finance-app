// Money invariant (see docs/architecture.md, "Money"):
//  1. Every amount is rounded to whole cents (grosze) before it is stored.
//  2. Every total is computed by adding integer cents, never by adding
//     fractional numbers. Integers are exact in a JS number up to 2^53
//     (~90 trillion in major units), so sums never drift, at any scale.
//  3. Converting currencies is the only operation that creates fractions of
//     a cent. Each converted item is rounded to cents first, then the cents
//     are added up, so a total always equals the sum of its displayed parts.
// Amounts stay plain numbers in major units (12.34) in the database and the
// API. Cents exist only inside the arithmetic.

// Amount in major units -> integer cents, rounding half away from zero.
// toPrecision(15) drops binary noise before rounding: 1.005 * 100 is
// 100.49999999999999 in floating point, but the decimal value is a half, so
// it has to become 101 (and 2.675 -> 268).
export const toCents = (amount: number): number =>
  Math.sign(amount) * Math.round(Number((Math.abs(amount) * 100).toPrecision(15))) || 0; // `|| 0` turns -0 into 0

export const fromCents = (cents: number): number => cents / 100;

export const roundMoney = (amount: number): number => fromCents(toCents(amount));

export const sumCents = (cents: number[]): number => cents.reduce((sum, c) => sum + c, 0);

export const sumMoney = (amounts: number[]): number => fromCents(sumCents(amounts.map(toCents)));
