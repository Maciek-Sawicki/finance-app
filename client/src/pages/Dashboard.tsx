"use client";

import { lazy, Suspense, useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { AccountsOverview } from "@/components/Dashboard/AccountsOverview";
import { BalanceHero } from "@/components/Dashboard/BalanceHero";
import { BudgetsOverview } from "@/components/Dashboard/BudgetsOverview";
import { DashboardCard, type Loadable } from "@/components/Dashboard/DashboardCard";
import { RecentTransactions } from "@/components/Dashboard/RecentTransactions";
import { Skeleton } from "@/components/ui/skeleton";
import { useDisplayCurrency } from "@/hooks/useDisplayCurrency";
import { useOnTransactionAdded } from "@/hooks/useOnTransactionAdded";
import type { AccountSummaryResponse, Budget, MonthlySummaryData, TotalBalanceResponse, Transaction } from "@/lib/types";
import { AccountsService } from "@/services/accounts";
import { BudgetsService } from "@/services/budgets";
import { DashboardService } from "@/services/dashboard";
import { TransactionsService } from "@/services/transactions";

// The chart library is the largest part of this page; the balance doesn't wait for it.
const CashFlowChart = lazy(() => import("@/components/Dashboard/CashFlowChart").then((module) => ({ default: module.CashFlowChart })));

export default function Dashboard() {
  const { currency, currencies, setCurrency, loading: settingsLoading } = useDisplayCurrency();

  const [balance, setBalance] = useState<Loadable<TotalBalanceResponse>>();
  const [summary, setSummary] = useState<Loadable<MonthlySummaryData>>();
  const [budgets, setBudgets] = useState<Loadable<Budget[]>>();
  const [transactions, setTransactions] = useState<Loadable<Transaction[]>>();
  const [accountSummary, setAccountSummary] = useState<Loadable<AccountSummaryResponse>>();

  // Each card fills in as its own request finishes. A reload keeps the old
  // numbers on screen until the new ones arrive, so they roll over instead of
  // flashing back to skeletons.
  const latest = useRef(0);
  const load = useCallback(() => {
    const request = ++latest.current;
    const run = <T,>(promise: Promise<T>, set: React.Dispatch<React.SetStateAction<Loadable<T>>>) =>
      promise.then(
        (data) => { if (request === latest.current) set(data); },
        (err) => {
          console.error("Error loading dashboard data:", err);
          if (request !== latest.current) return;
          set((previous) => previous ?? null);
          toast.error("Some dashboard data couldn't be refreshed.", { id: "dashboard-load" });
        }
      );

    run(AccountsService.getTotalBalanceAndCurrency(currency), setBalance);
    run(DashboardService.getMonthlySummary(currency), setSummary);
    run(BudgetsService.getBudgetsByType(currency, "active"), setBudgets);
    run(TransactionsService.getLastTransactions(7), setTransactions);
    run(AccountsService.getSummary(currency), setAccountSummary);
  }, [currency]);

  useEffect(() => {
    if (!settingsLoading) load();
  }, [load, settingsLoading]);
  useOnTransactionAdded(load);

  return (
    // Container queries: the sidebar takes a varying share of the window, so the
    // columns follow the space that is actually left.
    <div className="@container mx-auto w-full max-w-7xl md:px-6 md:pb-6">
    <div className="grid grid-flow-dense gap-4 @xl:grid-cols-2 @4xl:grid-cols-3">
      <h1 className="text-2xl font-semibold tracking-tight @xl:col-span-2 @4xl:col-span-3">Dashboard</h1>

      <div className="min-w-0 @xl:col-span-2 @4xl:col-span-3">
        <BalanceHero
          balance={balance}
          summary={summary}
          currency={currency}
          currencies={currencies}
          onCurrencyChange={setCurrency}
          onRetry={load}
        />
      </div>
      <Suspense
        fallback={
          <DashboardCard title="Income and expenses" className="@xl:col-span-2" data={undefined} onRetry={load} skeleton={<Skeleton className="h-64 w-full" />}>
            {() => null}
          </DashboardCard>
        }
      >
        <CashFlowChart className="@xl:col-span-2" summary={summary} onRetry={load} />
      </Suspense>
      <BudgetsOverview budgets={budgets} onRetry={load} />
      <RecentTransactions className="@xl:col-span-2" transactions={transactions} onRetry={load} />
      <AccountsOverview summary={accountSummary} onRetry={load} />
    </div>
    </div>
  );
}
