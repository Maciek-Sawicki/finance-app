import { TransactionRow, TransactionRowsSkeleton } from "@/components/Transactions/TransactionRow";
import type { Transaction } from "@/lib/types";
import { DashboardCard, type Loadable } from "./DashboardCard";

type RecentTransactionsProps = { transactions: Loadable<Transaction[]>; onRetry: () => void; className?: string };

export function RecentTransactions({ transactions, onRetry, className }: RecentTransactionsProps) {
  return (
    <DashboardCard
      title="Recent transactions"
      link={{ to: "/transactions/all", label: "View all" }}
      className={className}
      data={transactions}
      onRetry={onRetry}
      skeleton={<TransactionRowsSkeleton rows={7} />}
    >
      {(data) =>
        data.length === 0 ? (
          <p className="py-6 text-center text-sm text-muted-foreground">No transactions yet</p>
        ) : (
          <ul className="divide-y">
            {data.map((tx) => <TransactionRow key={tx._id} transaction={tx} />)}
          </ul>
        )
      }
    </DashboardCard>
  );
}
