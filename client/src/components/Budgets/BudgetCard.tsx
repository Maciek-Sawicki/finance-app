import { BudgetActions } from "@/components/Budgets/BudgetActions";
import { BudgetLeft } from "@/components/Budgets/BudgetLeft";
import { Card } from "@/components/ui/card";
import { ProgressBar } from "@/components/ui/progress";
import { Skeleton } from "@/components/ui/skeleton";
import { useCurrencyFormatter } from "@/hooks/useCurrencyFormatter";
import { budgetPeriod, budgetTimeLeft, isOverBudget } from "@/lib/budget";
import type { Budget } from "@/lib/types";

export function BudgetCard({ budget, onChanged }: { budget: Budget; onChanged: () => void }) {
  const { formatMoney, locale } = useCurrencyFormatter();
  const currency = budget.targetCurrency ?? budget.currency;
  const extras = [
    budget.currency !== currency && `Set as ${formatMoney(budget.limit ?? budget.amount, budget.currency)}`,
    !!budget.carriedOver && `${formatMoney(budget.carriedOver, budget.currency)} carried over`,
  ].filter(Boolean);

  return (
    <Card className="flex h-full min-h-52 flex-col p-5">
      <div className="flex items-center gap-3">
        <span aria-hidden className="grid size-10 shrink-0 place-items-center rounded-lg bg-accent text-lg">
          {budget.categoryId?.icon ?? "❔"}
        </span>
        <div className="min-w-0 flex-1">
          <h2 className="truncate font-semibold">{budget.categoryId?.name ?? "Deleted category"}</h2>
          <p className="truncate text-sm text-muted-foreground">
            {budget.recurrencePeriod ? <span className="capitalize">{budget.recurrencePeriod}</span> : "One-off"} · {budgetPeriod(budget, locale)}
          </p>
        </div>
        <BudgetActions budget={budget} onChanged={onChanged} />
      </div>

      <BudgetLeft budget={budget} className="mt-4 text-2xl font-semibold tracking-tight not-[.text-destructive]:text-foreground" />
      {extras.length > 0 && <p className="text-sm text-muted-foreground tabular-nums">{extras.join(" · ")}</p>}

      <div className="mt-auto pt-4">
        <div className="mb-1.5 flex flex-wrap justify-between gap-x-2 text-xs text-muted-foreground tabular-nums">
          <span>
            {formatMoney(budget.spent ?? 0, currency)} of {formatMoney(budget.convertedAmount ?? budget.amount, currency)}
          </span>
          <span>{budgetTimeLeft(budget)}</span>
        </div>
        <ProgressBar value={budget.progress ?? 0} color={isOverBudget(budget) ? "destructive" : "primary"} />
      </div>
    </Card>
  );
}

export function BudgetCardSkeleton() {
  return (
    <Card className="flex min-h-52 flex-col p-5">
      <div className="flex items-center gap-3">
        <Skeleton className="size-10 rounded-lg" />
        <div className="flex-1 space-y-2">
          <Skeleton className="h-4 w-1/2" />
          <Skeleton className="h-3 w-2/3" />
        </div>
      </div>
      <Skeleton className="mt-5 h-7 w-40" />
      <Skeleton className="mt-auto h-3 w-full" />
    </Card>
  );
}
