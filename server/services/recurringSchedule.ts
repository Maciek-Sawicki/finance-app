import type { RecurringTransactionAttrs } from "../models/recurringTransaction.model.js";

// Pure date math for recurring rules, kept apart from the processing service
// so every frequency can be unit-tested without a database.
//
// All arithmetic is in UTC: nextDueDate arrives from the client as a plain
// "YYYY-MM-DD" (UTC midnight), and local-time math would shift days depending
// on the server's time zone.

type ScheduleRule = Pick<RecurringTransactionAttrs, "frequency" | "customInterval" | "nextDueDate"> &
  Partial<Pick<RecurringTransactionAttrs, "anchorDay">>;

const DAY_OF_WEEK: Record<string, number> = { Sunday: 0, Monday: 1, Tuesday: 2, Wednesday: 3, Thursday: 4, Friday: 5, Saturday: 6 };
const WEEK_OF_MONTH: Record<string, number> = { First: 1, Second: 2, Third: 3, Fourth: 4, Last: -1 };

const daysInMonth = (year: number, month: number): number => new Date(Date.UTC(year, month + 1, 0)).getUTCDate();

const addDays = (date: Date, days: number): Date => {
  const result = new Date(date);
  result.setUTCDate(result.getUTCDate() + days);
  return result;
};

// Moves `months` ahead and lands on `day`, clamped to the target month's
// length - plain setUTCMonth() overflows (Jan 31 + 1 month = Mar 3, skipping
// February entirely).
const addMonths = (date: Date, months: number, day = date.getUTCDate()): Date => {
  const result = new Date(date);
  result.setUTCDate(1);
  result.setUTCMonth(result.getUTCMonth() + months);
  result.setUTCDate(Math.min(day, daysInMonth(result.getUTCFullYear(), result.getUTCMonth())));
  return result;
};

// The given weekday in the given week ("First".."Fourth", or "Last") of the
// month after `date`.
const nthWeekdayOfNextMonth = (date: Date, dayOfWeek: string, weekOfMonth: string): Date => {
  const targetDay = DAY_OF_WEEK[dayOfWeek]!;
  const targetWeek = WEEK_OF_MONTH[weekOfMonth]!;
  const year = date.getUTCFullYear();
  const month = date.getUTCMonth() + 1;

  if (targetWeek === -1) {
    const lastDay = new Date(Date.UTC(year, month + 1, 0));
    return addDays(lastDay, -((lastDay.getUTCDay() - targetDay + 7) % 7));
  }
  const firstDay = new Date(Date.UTC(year, month, 1));
  return addDays(firstDay, (targetDay - firstDay.getUTCDay() + 7) % 7 + 7 * (targetWeek - 1));
};

export const calculateNextDate = (rule: ScheduleRule): Date => {
  const current = new Date(rule.nextDueDate);
  // Month-based steps target the rule's anchor day, not the (possibly
  // clamped) current day - otherwise Jan 31 -> Feb 28 -> Mar 28 forever.
  // Rules saved before anchorDay existed fall back to the current day.
  const anchorDay = rule.anchorDay ?? current.getUTCDate();

  switch (rule.frequency) {
    case "daily": return addDays(current, 1);
    case "weekly": return addDays(current, 7);
    case "biweekly": return addDays(current, 14);
    case "monthly": return addMonths(current, 1, anchorDay);
    case "quarterly": return addMonths(current, 3, anchorDay);
    case "yearly": return addMonths(current, 12, anchorDay);
    case "custom": {
      const c = rule.customInterval ?? {};
      if (c.everyXDays) return addDays(current, c.everyXDays);
      if (c.everyXWeeks) return addDays(current, 7 * c.everyXWeeks);
      if (c.everyXMonths) return addMonths(current, c.everyXMonths, anchorDay);
      if (c.dayOfMonth) return addMonths(current, 1, c.dayOfMonth);
      if (c.dayOfWeek && c.weekOfMonth) return nthWeekdayOfNextMonth(current, c.dayOfWeek, c.weekOfMonth);
      break;
    }
  }
  // The model's validation makes this unreachable for saved rules; failing
  // loudly beats returning the same date and creating duplicates forever.
  throw new Error(`Cannot compute next date for frequency '${rule.frequency}'.`);
};
