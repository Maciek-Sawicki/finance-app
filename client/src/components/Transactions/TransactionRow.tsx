import type { ReactNode } from "react";
import { Skeleton } from "@/components/ui/skeleton";
import { useCurrencyFormatter } from "@/hooks/useCurrencyFormatter";
import { parseLocalDate } from "@/lib/date";
import type { Transaction } from "@/lib/types";
import { cn } from "@/lib/utils";

type TransactionRowProps = {
  transaction: Transaction;
  /** Off on an account's own page, where every row would repeat the same name. */
  showAccount?: boolean;
  actions?: ReactNode;
};

export function TransactionRow({ transaction: tx, showAccount = true, actions }: TransactionRowProps) {
  const { formatMoney, locale } = useCurrencyFormatter();
  const isIncome = tx.type === "income";
  const title = tx.description || tx.categoryId?.name || "Uncategorized";
  const date = parseLocalDate(tx.date);
  const details = [
    date.toLocaleDateString(locale, {
      month: "short",
      day: "numeric",
      year: date.getFullYear() === new Date().getFullYear() ? undefined : "numeric",
    }),
    !tx.settled && "Pending",
    tx.exclude && "Excluded",
    showAccount && tx.accountId?.name,
  ].filter(Boolean);

  return (
    // Rows are keyed by id: only a newly added one mounts, so only it animates.
    <li className="flex animate-in items-center gap-3 py-2.5 text-sm duration-300 fade-in slide-in-from-top-2 motion-reduce:animate-none">
      <span aria-hidden className="grid size-9 shrink-0 place-items-center rounded-lg bg-accent text-base">
        {tx.categoryId?.icon ?? "❔"}
      </span>
      <div className="min-w-0 flex-1">
        <p className="truncate font-medium">{title}</p>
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
      {actions}
    </li>
  );
}

export function TransactionRowsSkeleton({ rows }: { rows: number }) {
  return Array.from({ length: rows }, (_, i) => (
    <div key={i} className="flex items-center gap-3 border-b border-transparent py-2.5 last:border-0">
      <Skeleton className="size-9 rounded-lg" />
      <div className="flex-1 space-y-1.5">
        <Skeleton className="h-4 w-1/2" />
        <Skeleton className="h-3 w-1/3" />
      </div>
      <Skeleton className="h-4 w-20" />
    </div>
  ));
}
