import { TriangleAlert } from "lucide-react";
import { useCurrencyFormatter } from "@/hooks/useCurrencyFormatter";
import type { Budget } from "@/lib/types";
import { cn } from "@/lib/utils";

/** What is left of a budget, or by how much it is exceeded. */
export function BudgetLeft({ budget, className }: { budget: Budget; className?: string }) {
  const { formatMoney } = useCurrencyFormatter();
  const currency = budget.targetCurrency ?? budget.currency;
  const left = (budget.convertedAmount ?? budget.amount) - (budget.spent ?? 0);

  return left < 0 ? (
    <span className={cn("flex items-center gap-1 font-medium tabular-nums text-destructive", className)}>
      <TriangleAlert className="size-[1em]" aria-hidden /> {formatMoney(-left, currency)} over
    </span>
  ) : (
    <span className={cn("tabular-nums text-muted-foreground", className)}>{formatMoney(left, currency)} left</span>
  );
}
