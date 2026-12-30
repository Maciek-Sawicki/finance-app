"use client";

import { useState } from "react";
import { Plus } from "lucide-react";
import { Link } from "react-router-dom";
import { toast } from "sonner";
import { AccountCard, AccountCardSkeleton } from "@/components/Accounts/AccountCard";
import { AccountsSummary } from "@/components/Accounts/AccountsSummary";
import { CreateAccountDialog } from "@/components/Accounts/CreateAccountDialog";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { useAccounts } from "@/contexts/AccountsContext";
import { useConvertedAccounts } from "@/hooks/useConvertedAccounts";
import { useDisplayCurrency } from "@/hooks/useDisplayCurrency";
import { sumMoney } from "@/lib/money";
import type { Account } from "@/lib/types";
import { AccountsService } from "@/services/accounts";

export default function AccountsDashboard() {
  const { currency, currencies, setCurrency, loading: settingsLoading } = useDisplayCurrency();
  const { accounts, load } = useConvertedAccounts(currency, settingsLoading);
  const { refreshAccounts } = useAccounts(); // the sidebar's list
  const [createOpen, setCreateOpen] = useState(false);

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
          <Button variant="outline" onClick={() => setCreateOpen(true)}>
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
