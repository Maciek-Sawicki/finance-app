"use client";

import { Link } from "react-router-dom";
import { BudgetActions } from "@/components/Budgets/BudgetActions";
import { BudgetLeft } from "@/components/Budgets/BudgetLeft";
import { LoadError } from "@/components/Dashboard/DashboardCard";
import { TransactionRowsSkeleton } from "@/components/Transactions/TransactionRow";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { useBudgets } from "@/hooks/useBudgets";
import { useCurrencyFormatter } from "@/hooks/useCurrencyFormatter";
import { budgetPeriod } from "@/lib/budget";
import { monthLabel } from "@/lib/date";
import type { Budget } from "@/lib/types";

export default function BudgetsPage() {
  const { budgets, load } = useBudgets("all");
  const { formatMoney, locale } = useCurrencyFormatter();

  // Active ones first, then finished ones by the month they ended in.
  const groups = new Map<string, Budget[]>();
  const newestFirst = [...(budgets ?? [])].sort((a, b) => b.endDate.localeCompare(a.endDate));
  for (const budget of [...newestFirst.filter((b) => b.status === "active"), ...newestFirst.filter((b) => b.status !== "active")]) {
    const group = budget.status === "active" ? "Active" : monthLabel(budget.endDate.slice(0, 7), locale);
    groups.set(group, [...(groups.get(group) ?? []), budget]);
  }

  return (
    <div className="mx-auto w-full max-w-4xl space-y-4 md:px-6 md:pb-6" aria-busy={budgets === undefined}>
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <h1 className="text-2xl font-semibold tracking-tight">Budget history</h1>
        <Button variant="outline" asChild>
          <Link to="/budgets">Active budgets</Link>
        </Button>
      </div>

      {budgets === undefined ? (
        <Card className="px-5 py-2.5"><TransactionRowsSkeleton rows={6} /></Card>
      ) : budgets === null ? (
        <Card className="p-6"><LoadError onRetry={load} /></Card>
      ) : budgets.length === 0 ? (
        <Card className="p-10 text-center text-sm text-muted-foreground">No budgets yet</Card>
      ) : (
        [...groups].map(([group, items]) => (
          <section key={group}>
            <h2 className="mb-2 font-semibold first-letter:uppercase">{group}</h2>
            <Card className="px-5 py-1">
              <ul className="divide-y">
                {items.map((budget) => {
                  const currency = budget.targetCurrency ?? budget.currency;
                  return (
                    <li key={budget._id} className="flex items-center gap-3 py-2.5 text-sm">
                      <span aria-hidden className="grid size-9 shrink-0 place-items-center rounded-lg bg-accent text-base">
                        {budget.categoryId?.icon ?? "❔"}
                      </span>
                      {/* Name and amounts side by side, or stacked on a phone where both would be cut. */}
                      <div className="min-w-0 flex-1 sm:flex sm:items-center sm:justify-between sm:gap-3">
                      <div className="min-w-0">
                        <p className="truncate font-medium">{budget.categoryId?.name ?? "Deleted category"}</p>
                        <p className="truncate text-xs text-muted-foreground">{budgetPeriod(budget, locale)}</p>
                      </div>
                      <div className="flex flex-col whitespace-nowrap sm:items-end">
                        <BudgetLeft budget={budget} />
                        <span className="text-xs text-muted-foreground tabular-nums max-sm:hidden">
                          {formatMoney(budget.spent ?? 0, currency)} of {formatMoney(budget.convertedAmount ?? budget.amount, currency)}
                        </span>
                      </div>
                      </div>
                      <BudgetActions budget={budget} onChanged={load} />
                    </li>
                  );
                })}
              </ul>
            </Card>
          </section>
        ))
      )}
    </div>
  );
}
