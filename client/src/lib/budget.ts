import { parseLocalDate } from "@/lib/date";
import type { Budget } from "@/lib/types";

export const isOverBudget = (budget: Budget) => (budget.spent ?? 0) > (budget.convertedAmount ?? budget.amount);

/** "Dec 1 – 31, 2026" in the user's locale; both days are included. */
export const budgetPeriod = (budget: Budget, locale: string) =>
  new Intl.DateTimeFormat(locale, { day: "numeric", month: "short", year: "numeric" }).formatRange(
    parseLocalDate(budget.startDate),
    parseLocalDate(budget.endDate)
  );

/** How long an active budget still runs; its last day counts in full. */
export const budgetTimeLeft = (budget: Budget, now = new Date()) => {
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  // Rounded: a day is 23 or 25 hours long when the clocks change.
  const daysUntil = (day: string) => Math.round((parseLocalDate(day).getTime() - today.getTime()) / 86_400_000);
  const plural = (days: number) => `${days} ${days === 1 ? "day" : "days"}`;

  const start = daysUntil(budget.startDate);
  if (start > 0) return `Starts in ${plural(start)}`;
  const end = daysUntil(budget.endDate);
  return end <= 0 ? "Last day" : `${plural(end)} left`;
};
