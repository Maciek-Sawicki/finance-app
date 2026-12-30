// The API stores dates as calendar days ("YYYY-MM-DD", UTC midnight on the
// server). In the browser they must be read and written in local time:
// toISOString() and new Date("YYYY-MM-DD") are UTC and shift the day near
// midnight or west of Greenwich.

/** The local calendar day of `date` (default: today) as "YYYY-MM-DD". */
export const localDateString = (date: Date = new Date()): string => {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
};

/** Local midnight of a "YYYY-MM-DD" (or full ISO) API date, for pickers and display. */
export const parseLocalDate = (value: string): Date => {
  const [year, month, day] = value.slice(0, 10).split("-").map(Number);
  return new Date(year!, month! - 1, day!);
};

/** "2026-12" as "December 2026" in the user's locale. */
export const monthLabel = (month: string, locale: string): string =>
  parseLocalDate(`${month}-01`).toLocaleDateString(locale, { month: "long", year: "numeric" });
