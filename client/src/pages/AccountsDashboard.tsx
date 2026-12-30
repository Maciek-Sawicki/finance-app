"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { isAxiosError } from "axios";
import { Plus } from "lucide-react";
import { Link } from "react-router-dom";
import { toast } from "sonner";
import { AccountCard, AccountCardSkeleton } from "@/components/Accounts/AccountCard";
import { AccountsSummary } from "@/components/Accounts/AccountsSummary";
import { CreateAccountDialog } from "@/components/Accounts/CreateAccountDialog";
import type { Loadable } from "@/components/Dashboard/DashboardCard";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { useAccounts } from "@/contexts/AccountsContext";
import { useDisplayCurrency } from "@/hooks/useDisplayCurrency";
import { sumMoney } from "@/lib/money";
import type { Account } from "@/lib/types";
import { AccountsService } from "@/services/accounts";

export default function AccountsDashboard() {
  const { currency, currencies, setCurrency, loading: settingsLoading } = useDisplayCurrency();
  const { refreshAccounts } = useAccounts(); // the sidebar's list
  const [accounts, setAccounts] = useState<Loadable<Account[]>>();
  const [createOpen, setCreateOpen] = useState(false);

  const latest = useRef(0);
  const load = useCallback(async () => {
    const request = ++latest.current;
    try {
      const data = await AccountsService.getAll(currency);
      if (request === latest.current) setAccounts(data);
    } catch (err) {
      if (request !== latest.current) return;
      // The API answers 404 when the user has no accounts.
      if (isAxiosError(err) && err.response?.status === 404) return setAccounts([]);
      console.error("Error loading accounts:", err);
      setAccounts((previous) => previous ?? null);
      toast.error("Accounts couldn't be refreshed.", { id: "accounts-load" });
    }
  }, [currency]);

  useEffect(() => {
    if (!settingsLoading) load();
  }, [load, settingsLoading]);

  const handleCreate = async (data: Partial<Account>) => {
    await AccountsService.create(data);
    toast.success("Account added");
    load();
    refreshAccounts();
  };

  const converted = (account: Account) => account.convertedBalance ?? 0;
  const held = sumMoney((accounts ?? []).map((a) => Math.max(0, converted(a))));

  return (
    <div className="@container mx-auto w-full max-w-7xl md:px-6 md:pb-6">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <h1 className="text-2xl font-semibold tracking-tight">Accounts</h1>
        <div className="flex gap-2">
          <Button variant="outline" asChild>
            <Link to="/accounts/all">Manage</Link>
          </Button>
          <Button onClick={() => setCreateOpen(true)}>
            <Plus /> Add account
          </Button>
        </div>
      </div>

      <AccountsSummary
        accounts={accounts}
        currency={currency}
        currencies={currencies}
        onCurrencyChange={setCurrency}
        onRetry={load}
      />

      {accounts?.length === 0 ? (
        <Card className="mt-4 p-10 text-center text-sm text-muted-foreground">
          No accounts yet. Add your first one to start tracking your money.
        </Card>
      ) : (
        accounts !== null && (
          <ul className="mt-4 grid gap-4 @xl:grid-cols-2 @4xl:grid-cols-3">
            {accounts
              ? [...accounts].sort((a, b) => converted(b) - converted(a)).map((account) => (
                  <li key={account._id} className="min-w-0 animate-in duration-300 fade-in motion-reduce:animate-none">
                    <AccountCard account={account} share={converted(account) > 0 ? (converted(account) / held) * 100 : null} />
                  </li>
                ))
              : Array.from({ length: 6 }, (_, i) => <li key={i}><AccountCardSkeleton /></li>)}
          </ul>
        )
      )}

      <CreateAccountDialog open={createOpen} onClose={() => setCreateOpen(false)} onSave={handleCreate} />
    </div>
  );
}
