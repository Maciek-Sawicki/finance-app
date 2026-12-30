// UTC calendar arithmetic shared by recurring transactions and budgets.
// Dates in this app are calendar days stored as UTC midnight (the client
// sends "YYYY-MM-DD"), so local-time math would shift days with the
// server's time zone.

export const DAY_MS = 24 * 60 * 60 * 1000;

export const daysInMonth = (year: number, month: number): number => new Date(Date.UTC(year, month + 1, 0)).getUTCDate();

export const addDays = (date: Date, days: number): Date => {
  const result = new Date(date);
  result.setUTCDate(result.getUTCDate() + days);
  return result;
};

// Moves `months` ahead and lands on `day`, clamped to the target month's
// length - plain setUTCMonth() overflows (Jan 31 + 1 month = Mar 3, skipping
// February entirely).
export const addMonths = (date: Date, months: number, day = date.getUTCDate()): Date => {
  const result = new Date(date);
  result.setUTCDate(1);
  result.setUTCMonth(result.getUTCMonth() + months);
  result.setUTCDate(Math.min(day, daysInMonth(result.getUTCFullYear(), result.getUTCMonth())));
  return result;
};
