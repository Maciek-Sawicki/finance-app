import type { RecurringTransaction } from "@/lib/types";

export const FREQUENCIES = {
  daily: "Every day",
  weekly: "Every week",
  biweekly: "Every 2 weeks",
  monthly: "Every month",
  quarterly: "Every quarter",
  yearly: "Every year",
  custom: "Custom",
} as const;

export const WEEKDAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
export const WEEKS_OF_MONTH = ["First", "Second", "Third", "Fourth", "Last"];

const every = (count: number, unit: string) => (count === 1 ? `Every ${unit}` : `Every ${count} ${unit}s`);

/** How often a rule repeats, in words. */
export const describeFrequency = ({ frequency, customInterval: c }: RecurringTransaction): string => {
  if (frequency !== "custom" || !c) return FREQUENCIES[frequency];
  if (c.everyXDays) return every(c.everyXDays, "day");
  if (c.everyXWeeks) return every(c.everyXWeeks, "week");
  if (c.everyXMonths) return every(c.everyXMonths, "month");
  if (c.dayOfMonth) return `Day ${c.dayOfMonth} of every month`;
  if (c.dayOfWeek && c.weekOfMonth) return `${c.weekOfMonth} ${c.dayOfWeek} of every month`;
  return FREQUENCIES.custom;
};
