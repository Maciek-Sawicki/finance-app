"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Plus } from "lucide-react";
import { toast } from "sonner";
import { AccountsOverview } from "@/components/Dashboard/AccountsOverview";
import { BalanceHero } from "@/components/Dashboard/BalanceHero";
import { BudgetsOverview } from "@/components/Dashboard/BudgetsOverview";
import { CashFlowChart } from "@/components/Dashboard/CashFlowChart";
import type { Loadable } from "@/components/Dashboard/DashboardCard";
import { RecentTransactions } from "@/components/Dashboard/RecentTransactions";
import { CreateTransactionDialog } from "@/components/Transactions/CreateTransactionDialog";
import { Button } from "@/components/ui/button";
import { useAccounts } from "@/contexts/AccountsContext";
import { useCategories } from "@/contexts/CategoriesContext";
import { useDisplayCurrency } from "@/hooks/useDisplayCurrency";
import type { AccountSummaryResponse, Budget, MonthlySummaryData, TotalBalanceResponse, Transaction } from "@/lib/types";
import { AccountsService } from "@/services/accounts";
import { BudgetsService } from "@/services/budgets";
import { DashboardService } from "@/services/dashboard";
import { TransactionsService } from "@/services/transactions";

export default function Dashboard() {
  const { currency, currencies, setCurrency, loading: settingsLoading } = useDisplayCurrency();
  const { accounts } = useAccounts();
  const { categories } = useCategories();

  const [balance, setBalance] = useState<Loadable<TotalBalanceResponse>>();
  const [summary, setSummary] = useState<Loadable<MonthlySummaryData>>();
  const [budgets, setBudgets] = useState<Loadable<Budget[]>>();
  const [transactions, setTransactions] = useState<Loadable<Transaction[]>>();
  const [accountSummary, setAccountSummary] = useState<Loadable<AccountSummaryResponse>>();
  const [createOpen, setCreateOpen] = useState(false);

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

  const handleSave = async (data: Partial<Transaction>) => {
    if (data.type === "transfer") await TransactionsService.createTransfer(data);
    else await TransactionsService.create(data);
    toast.success(data.type === "transfer" ? "Transfer added" : "Transaction added");
    load();
  };

  return (
    // Container queries: the sidebar takes a varying share of the window, so the
    // columns follow the space that is actually left.
    <div className="@container mx-auto w-full max-w-7xl md:px-6 md:pb-6">
    <div className="grid grid-flow-dense gap-4 @xl:grid-cols-2 @4xl:grid-cols-3">
      <div className="flex items-center justify-between gap-4 @xl:col-span-2 @4xl:col-span-3">
        <h1 className="text-2xl font-semibold tracking-tight">Dashboard</h1>
        <Button onClick={() => setCreateOpen(true)}>
          <Plus /> Add transaction
        </Button>
      </div>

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
      <CashFlowChart className="@xl:col-span-2" summary={summary} onRetry={load} />
      <BudgetsOverview budgets={budgets} onRetry={load} />
      <RecentTransactions className="@xl:col-span-2" transactions={transactions} onRetry={load} />
      <AccountsOverview summary={accountSummary} onRetry={load} />

      <CreateTransactionDialog
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        accounts={accounts}
        categories={categories}
        onSave={handleSave}
      />
    </div>
    </div>
  );
}
