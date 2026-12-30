"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Plus } from "lucide-react";
import { toast } from "sonner";
import { LoadError, type Loadable } from "@/components/Dashboard/DashboardCard";
import { RecurringActions } from "@/components/RecurringTransactions/RecurringActions";
import { RecurringDialog } from "@/components/RecurringTransactions/RecurringDialog";
import { TransactionRowsSkeleton } from "@/components/Transactions/TransactionRow";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { useAccounts } from "@/contexts/AccountsContext";
import { useCategories } from "@/contexts/CategoriesContext";
import { useCurrencyFormatter } from "@/hooks/useCurrencyFormatter";
import { parseLocalDate } from "@/lib/date";
import { describeFrequency } from "@/lib/recurring";
import type { RecurringTransaction } from "@/lib/types";
import { cn } from "@/lib/utils";
import { RecurringTransactionsService } from "@/services/recurringTransactions";

export default function RecurringTransactionsPage() {
  const { accounts } = useAccounts();
  const { categories, loadable: loadedCategories } = useCategories();
  const { formatMoney, formatNumber, locale } = useCurrencyFormatter();
  const [rules, setRules] = useState<Loadable<RecurringTransaction[]>>();
  const [createOpen, setCreateOpen] = useState(false);

  const latest = useRef(0);
  const load = useCallback(async () => {
    const request = ++latest.current;
    try {
      const data = await RecurringTransactionsService.getAll();
      if (request === latest.current) setRules(data);
    } catch (err) {
      if (request !== latest.current) return;
      console.error("Error loading recurring transactions:", err);
      setRules((previous) => previous ?? null);
      toast.error("Recurring transactions couldn't be refreshed.", { id: "recurring-load" });
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const renderRule = (rule: RecurringTransaction) => {
    const account = accounts.find((a) => a._id === rule.accountId);
    const category = categories.find((c) => c._id === rule.categoryId);
    // Not before the lists are in: until then every rule would look broken.
    const problem =
      accounts.length > 0 && !account ? "Account deleted" : loadedCategories && !category ? "Category deleted" : null;
    const isIncome = category?.type === "income";
    const date = parseLocalDate(rule.nextDueDate);
    const next = date.toLocaleDateString(locale, {
      month: "short",
      day: "numeric",
      year: date.getFullYear() === new Date().getFullYear() ? undefined : "numeric",
    });

    return (
      <li key={rule._id} className="flex items-center gap-3 py-2.5 text-sm">
        <span aria-hidden className={cn("grid size-9 shrink-0 place-items-center rounded-lg bg-accent text-base", !rule.isActive && "opacity-60")}>
          {category?.icon ?? "❔"}
        </span>
        {/* On phones the details get the full width under the name and amount. */}
        <div className="grid min-w-0 flex-1 grid-cols-[1fr_auto] gap-x-3">
          <p className="truncate font-medium">{rule.name}</p>
          <span
            className={cn(
              "font-semibold whitespace-nowrap tabular-nums sm:row-span-2 sm:self-center",
              !rule.isActive ? "text-muted-foreground" : isIncome && "text-positive"
            )}
          >
            {category && (isIncome ? "+" : "−")}
            {account ? formatMoney(rule.amount, account.currency) : formatNumber(rule.amount)}
          </span>
          <p className="truncate text-xs text-muted-foreground max-sm:col-span-2">
            {problem && <span className="font-medium text-destructive">{problem} · </span>}
            {rule.isActive && `${next} · `}
            {describeFrequency(rule)}
            {account && ` · ${account.name}`}
          </p>
        </div>
        <RecurringActions rule={rule} broken={problem !== null} onChanged={load} />
      </li>
    );
  };

  const sorted = [...(rules ?? [])].sort((a, b) => a.nextDueDate.localeCompare(b.nextDueDate) || a.name.localeCompare(b.name));
  const active = sorted.filter((r) => r.isActive);
  const paused = sorted.filter((r) => !r.isActive);

  return (
    <div className="mx-auto w-full max-w-4xl space-y-4 md:px-6 md:pb-6" aria-busy={rules === undefined}>
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <h1 className="text-2xl font-semibold tracking-tight">Recurring transactions</h1>
        <Button variant="outline" onClick={() => setCreateOpen(true)}>
          <Plus /> Add recurring
        </Button>
      </div>

      {rules === null ? (
        <Card className="p-6"><LoadError onRetry={load} /></Card>
      ) : rules === undefined ? (
        <Card className="px-5 py-1"><TransactionRowsSkeleton rows={6} /></Card>
      ) : rules.length === 0 ? (
        <Card className="p-10 text-center text-sm text-muted-foreground">
          Add rent, salary or a subscription once, and it will be added on every due date.
        </Card>
      ) : (
        <>
          {active.length > 0 && (
            <section>
              <h2 className="mb-2 font-semibold">Coming up</h2>
              <Card className="px-5 py-1"><ul className="divide-y">{active.map(renderRule)}</ul></Card>
            </section>
          )}
          {paused.length > 0 && (
            <section>
              <h2 className="mb-2 font-semibold">Paused</h2>
              <Card className="px-5 py-1"><ul className="divide-y">{paused.map(renderRule)}</ul></Card>
            </section>
          )}
        </>
      )}

      <RecurringDialog open={createOpen} onClose={() => setCreateOpen(false)} onSaved={load} />
    </div>
  );
}
