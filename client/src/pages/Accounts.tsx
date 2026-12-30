"use client";

import { useState } from "react";
import { Plus } from "lucide-react";
import { Link } from "react-router-dom";
import { toast } from "sonner";
import { AccountActions } from "@/components/Accounts/AccountActions";
import { CreateAccountDialog } from "@/components/Accounts/CreateAccountDialog";
import { LoadError } from "@/components/Dashboard/DashboardCard";
import { TransactionRowsSkeleton } from "@/components/Transactions/TransactionRow";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { useAccounts } from "@/contexts/AccountsContext";
import { useConvertedAccounts } from "@/hooks/useConvertedAccounts";
import { useCurrencyFormatter } from "@/hooks/useCurrencyFormatter";
import { useDisplayCurrency } from "@/hooks/useDisplayCurrency";
import type { Account } from "@/lib/types";
import { AccountsService } from "@/services/accounts";

export default function Accounts() {
  const { currency, loading: settingsLoading } = useDisplayCurrency();
  const { accounts, load } = useConvertedAccounts(currency, settingsLoading);
  const { refreshAccounts } = useAccounts(); // the sidebar's list
  const { formatMoney } = useCurrencyFormatter();
  const [createOpen, setCreateOpen] = useState(false);

  const handleCreate = async (data: Partial<Account>) => {
    await AccountsService.create(data);
    toast.success("Account added");
    load();
    refreshAccounts();
  };

  return (
    <div className="mx-auto w-full max-w-4xl md:px-6 md:pb-6">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <h1 className="text-2xl font-semibold tracking-tight">Manage accounts</h1>
        <Button variant="outline" onClick={() => setCreateOpen(true)}>
          <Plus /> Add account
        </Button>
      </div>

      <Card className="px-5 py-2.5" aria-busy={accounts === undefined}>
        {accounts === undefined ? (
          <TransactionRowsSkeleton rows={5} />
        ) : accounts === null ? (
          <LoadError onRetry={load} />
        ) : accounts.length === 0 ? (
          <p className="py-10 text-center text-sm text-muted-foreground">No accounts yet</p>
        ) : (
          <ul className="divide-y">
            {accounts.map((account) => (
              <li key={account._id} className="flex items-center gap-3 py-2.5 text-sm">
                <span aria-hidden className="grid size-9 shrink-0 place-items-center rounded-lg bg-accent text-base">
                  {account.icon || "🏦"}
                </span>
                <div className="min-w-0 flex-1">
                  <Link to={`/accounts/${account._id}`} className="block truncate font-medium hover:underline">
                    {account.name}
                  </Link>
                  <p className="truncate text-xs text-muted-foreground">
                    {account.isDefault && "Default · "}
                    <span className="capitalize">{account.type}</span>
                    {account.description && ` · ${account.description}`}
                  </p>
                </div>
                <span className="whitespace-nowrap font-semibold tabular-nums">
                  {formatMoney(account.balance, account.currency)}
                </span>
                <AccountActions account={account} onChanged={load} onDeleted={load} />
              </li>
            ))}
          </ul>
        )}
      </Card>

      <CreateAccountDialog open={createOpen} onClose={() => setCreateOpen(false)} onSave={handleCreate} />
    </div>
  );
}
