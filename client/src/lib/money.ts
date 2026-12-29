// Client copy of server/libs/utils/money.ts (separate package): money totals
// are added as integer cents, so a displayed total always equals the sum of
// the displayed parts to the cent.

// toPrecision(15) drops binary noise first (1.005 * 100 = 100.49999999999999 -> 100.5).
export const toCents = (amount: number): number =>
  Math.sign(amount) * Math.round(Number((Math.abs(amount) * 100).toPrecision(15))) || 0;

export const sumMoney = (amounts: number[]): number =>
  amounts.reduce((sum, amount) => sum + toCents(amount), 0) / 100;
