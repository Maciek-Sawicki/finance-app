"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { isAxiosError } from "axios";
import { Plus } from "lucide-react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { toast } from "sonner";
import { AccountActions } from "@/components/Accounts/AccountActions";
import { LoadError, type Loadable } from "@/components/Dashboard/DashboardCard";
import { MoneyFlow } from "@/components/MoneyFlow";
import { CreateTransactionDialog } from "@/components/Transactions/CreateTransactionDialog";
import { TransactionList } from "@/components/Transactions/TransactionList";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { useAccounts } from "@/contexts/AccountsContext";
import { useCategories } from "@/contexts/CategoriesContext";
import { useCurrencyFormatter } from "@/hooks/useCurrencyFormatter";
import type { Account, Transaction } from "@/lib/types";
import { AccountsService } from "@/services/accounts";
import { TransactionsService } from "@/services/transactions";

export default function AccountPage() {
  const { id = "" } = useParams<{ id: string }>();
  // Keyed, so moving to another account from the sidebar starts clean.
  return <AccountView key={id} id={id} />;
}

function AccountView({ id }: { id: string }) {
  const navigate = useNavigate();
  const { accounts } = useAccounts();
  const { categories } = useCategories();
  const { formatMoney } = useCurrencyFormatter();
  const [account, setAccount] = useState<Loadable<Account>>();
  const [notFound, setNotFound] = useState(false);
  const [refreshSignal, setRefreshSignal] = useState(0);
  const [createOpen, setCreateOpen] = useState(false);

  const latest = useRef(0);
  const load = useCallback(async () => {
    const request = ++latest.current;
    try {
      const data = await AccountsService.getById(id);
      if (request === latest.current) setAccount(data);
    } catch (err) {
      if (request !== latest.current) return;
      if (isAxiosError(err) && err.response?.status === 404) return setNotFound(true);
      console.error("Error loading account:", err);
      setAccount((previous) => previous ?? null);
      toast.error("The account couldn't be refreshed.", { id: "account-load" });
    }
  }, [id]);

  useEffect(() => {
    load();
  }, [load]);

  const refresh = () => {
    load();
    setRefreshSignal((signal) => signal + 1);
  };

  const handleSave = async (data: Partial<Transaction>) => {
    if (data.type === "transfer") await TransactionsService.createTransfer(data);
    else await TransactionsService.create(data);
    toast.success(data.type === "transfer" ? "Transfer added" : "Transaction added");
    refresh();
  };

  if (notFound)
    return (
      <Card className="mx-auto max-w-4xl items-center p-10 text-center text-sm">
        <p className="mb-4">This account doesn't exist or was deleted.</p>
        <Button variant="outline" asChild>
          <Link to="/accounts">Go to accounts</Link>
        </Button>
      </Card>
    );

  return (
    <div className="mx-auto w-full max-w-4xl space-y-4 md:px-6 md:pb-6">
      <Card className="p-6" aria-busy={account === undefined}>
        {account === null ? (
          <LoadError onRetry={load} />
        ) : account === undefined ? (
          <div className="min-h-[152px]">
            <div className="flex items-center gap-3">
              <Skeleton className="size-11 rounded-lg" />
              <div className="flex-1 space-y-2">
                <Skeleton className="h-5 w-40" />
                <Skeleton className="h-3 w-24" />
              </div>
            </div>
            <Skeleton className="mt-6 h-10 w-64 max-w-full" />
          </div>
        ) : (
          <div className="flex min-h-[152px] flex-col justify-between gap-6">
            <div className="flex items-center gap-3">
              <span aria-hidden className="grid size-11 shrink-0 place-items-center rounded-lg bg-accent text-xl">
                {account.icon || "🏦"}
              </span>
              <div className="min-w-0 flex-1">
                <h1 className="truncate text-xl font-semibold tracking-tight">{account.name}</h1>
                <p className="truncate text-sm text-muted-foreground">
                  {account.isDefault && "Default · "}
                  <span className="capitalize">{account.type}</span>
                  {account.description && ` · ${account.description}`}
                </p>
              </div>
              <AccountActions account={account} onChanged={refresh} onDeleted={() => navigate("/accounts", { replace: true })} />
            </div>
            <div className="flex flex-wrap items-end justify-between gap-4">
              <div className="min-w-0 tabular-nums">
                <p className="text-3xl font-semibold tracking-tight sm:text-4xl">
                  <MoneyFlow value={account.balance} currency={account.currency} />
                </p>
                {account.balanceAfterRP !== account.balance && (
                  <p className="text-sm text-muted-foreground">
                    {formatMoney(account.balanceAfterRP, account.currency)} after pending
                  </p>
                )}
              </div>
              <Button onClick={() => setCreateOpen(true)}>
                <Plus /> Add transaction
              </Button>
            </div>
          </div>
        )}
      </Card>

      <TransactionList accountId={id} refreshSignal={refreshSignal} onChanged={refresh} />

      <CreateTransactionDialog
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        accounts={accounts}
        categories={categories}
        defaultAccountId={id}
        onSave={handleSave}
      />
    </div>
  );
}
