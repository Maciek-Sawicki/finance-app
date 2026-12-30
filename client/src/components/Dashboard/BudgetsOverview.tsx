import { TriangleAlert } from "lucide-react";
import { ProgressBar } from "@/components/ui/progress";
import { Skeleton } from "@/components/ui/skeleton";
import { useCurrencyFormatter } from "@/hooks/useCurrencyFormatter";
import type { Budget } from "@/lib/types";
import { DashboardCard, type Loadable } from "./DashboardCard";

const SHOWN = 5;

type BudgetsOverviewProps = { budgets: Loadable<Budget[]>; onRetry: () => void; className?: string };

export function BudgetsOverview({ budgets, onRetry, className }: BudgetsOverviewProps) {
  const { formatMoney } = useCurrencyFormatter();

  return (
    <DashboardCard
      title="Budgets"
      link={{ to: "/budgets", label: "View all" }}
      className={className}
      data={budgets}
      onRetry={onRetry}
      skeleton={Array.from({ length: 4 }, (_, i) => (
        <div key={i} className="mb-5 space-y-2.5">
          <Skeleton className="h-4 w-2/3" />
          <Skeleton className="h-3 w-full" />
        </div>
      ))}
    >
      {(data) =>
        data.length === 0 ? (
          <p className="py-6 text-center text-sm text-muted-foreground">No active budgets</p>
        ) : (
          <ul className="space-y-5">
            {/* Most used first, so the exceeded ones lead. */}
            {[...data].sort((a, b) => (b.progress ?? 0) - (a.progress ?? 0)).slice(0, SHOWN).map((budget) => {
              const currency = budget.targetCurrency ?? budget.currency;
              const left = (budget.convertedAmount ?? budget.amount) - (budget.spent ?? 0);
              const isOver = left < 0;
              return (
                <li key={budget._id} className="text-sm">
                  <div className="mb-2 flex flex-wrap items-center justify-between gap-x-2">
                    <span className="font-medium">
                      {budget.categoryId?.icon} {budget.categoryId?.name ?? "Deleted category"}
                    </span>
                    {isOver ? (
                      <span className="flex items-center gap-1 font-medium tabular-nums text-destructive">
                        <TriangleAlert className="size-3.5" aria-hidden /> {formatMoney(-left, currency)} over
                      </span>
                    ) : (
                      <span className="tabular-nums text-muted-foreground">{formatMoney(left, currency)} left</span>
                    )}
                  </div>
                  <ProgressBar value={budget.progress ?? 0} color={isOver ? "destructive" : "primary"} className="h-2" />
                </li>
              );
            })}
          </ul>
        )
      }
    </DashboardCard>
  );
}
