import { Link } from "react-router-dom";
import { Skeleton } from "@/components/ui/skeleton";
import { useAccounts } from "@/contexts/AccountsContext";
import { useCurrencyFormatter } from "@/hooks/useCurrencyFormatter";
import type { AccountSummaryResponse } from "@/lib/types";
import { DashboardCard, type Loadable } from "./DashboardCard";

type AccountsOverviewProps = { summary: Loadable<AccountSummaryResponse>; onRetry: () => void; className?: string };

export function AccountsOverview({ summary, onRetry, className }: AccountsOverviewProps) {
  const { accounts } = useAccounts();
  const { formatMoney } = useCurrencyFormatter();

  return (
    <DashboardCard
      title="Accounts"
      link={{ to: "/accounts", label: "View all" }}
      className={className}
      data={summary}
      onRetry={onRetry}
      skeleton={Array.from({ length: 5 }, (_, i) => (
        <div key={i} className="flex items-center justify-between py-3.5">
          <Skeleton className="h-4 w-1/3" />
          <Skeleton className="h-4 w-24" />
        </div>
      ))}
    >
      {({ accounts: rows, currency }) =>
        rows.length === 0 ? (
          <p className="py-6 text-center text-sm text-muted-foreground">
            <Link to="/accounts" className="font-medium text-primary underline-offset-4 hover:underline">Add your first account</Link> to start.
          </p>
        ) : (
          <ul className="-mx-2">
            {[...rows].sort((a, b) => b.convertedSettled - a.convertedSettled).map((row) => (
              <li key={row.id}>
                <Link
                  to={`/accounts/${row.id}`}
                  className="flex items-center gap-3 rounded-lg px-2 py-2.5 text-sm outline-none transition-colors hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <span aria-hidden>{accounts.find((a) => a._id === row.id)?.icon ?? "🏦"}</span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-medium">{row.name}</span>
                    {row.isDefault && <span className="text-xs text-muted-foreground">Default</span>}
                  </span>
                  <span className="text-right tabular-nums">
                    <span className="block font-semibold">{formatMoney(row.originalSettled, row.currency)}</span>
                    {row.currency !== currency && (
                      <span className="text-xs text-muted-foreground">≈ {formatMoney(row.convertedSettled, currency)}</span>
                    )}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        )
      }
    </DashboardCard>
  );
}
