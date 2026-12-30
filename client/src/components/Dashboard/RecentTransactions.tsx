import { Skeleton } from "@/components/ui/skeleton";
import { useCurrencyFormatter } from "@/hooks/useCurrencyFormatter";
import { parseLocalDate } from "@/lib/date";
import type { Transaction } from "@/lib/types";
import { cn } from "@/lib/utils";
import { DashboardCard, type Loadable } from "./DashboardCard";

type RecentTransactionsProps = { transactions: Loadable<Transaction[]>; onRetry: () => void; className?: string };

export function RecentTransactions({ transactions, onRetry, className }: RecentTransactionsProps) {
  const { formatMoney, locale } = useCurrencyFormatter();

  return (
    <DashboardCard
      title="Recent transactions"
      link={{ to: "/transactions/all", label: "View all" }}
      className={className}
      data={transactions}
      onRetry={onRetry}
      skeleton={Array.from({ length: 7 }, (_, i) => (
        <div key={i} className="flex items-center gap-3 border-b border-transparent py-2.5 last:border-0">
          <Skeleton className="size-9 rounded-lg" />
          <div className="flex-1 space-y-1.5">
            <Skeleton className="h-4 w-1/2" />
            <Skeleton className="h-3 w-1/3" />
          </div>
          <Skeleton className="h-4 w-20" />
        </div>
      ))}
    >
      {(data) =>
        data.length === 0 ? (
          <p className="py-6 text-center text-sm text-muted-foreground">No transactions yet</p>
        ) : (
          <ul className="divide-y">
            {data.map((tx) => {
              const isIncome = tx.type === "income";
              const details = [
                parseLocalDate(tx.date).toLocaleDateString(locale, { month: "short", day: "numeric" }),
                !tx.settled && "Pending",
                tx.accountId?.name,
              ].filter(Boolean);
              return (
                // Keyed by id: only a newly added row mounts, so only it animates.
                <li key={tx._id} className="flex animate-in items-center gap-3 py-2.5 text-sm duration-300 fade-in slide-in-from-top-2 motion-reduce:animate-none">
                  <span aria-hidden className="grid size-9 shrink-0 place-items-center rounded-lg bg-accent text-base">
                    {tx.categoryId?.icon ?? "❔"}
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-medium">{tx.description || tx.categoryId?.name || "Uncategorized"}</p>
                    <p className="truncate text-xs text-muted-foreground">{details.join(" · ")}</p>
                  </div>
                  <span
                    className={cn(
                      "whitespace-nowrap font-semibold tabular-nums",
                      tx.transferId ? "text-muted-foreground" : isIncome && "text-positive"
                    )}
                  >
                    {isIncome ? "+" : "−"}
                    {formatMoney(tx.amount, tx.accountId?.currency ?? "USD")}
                  </span>
                </li>
              );
            })}
          </ul>
        )
      }
    </DashboardCard>
  );
}
