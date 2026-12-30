"use client";

import { useState } from "react";
import { Plus } from "lucide-react";
import { toast } from "sonner";
import { CreateTransactionDialog } from "@/components/Transactions/CreateTransactionDialog";
import { TransactionList } from "@/components/Transactions/TransactionList";
import { Button } from "@/components/ui/button";
import { useAccounts } from "@/contexts/AccountsContext";
import { useCategories } from "@/contexts/CategoriesContext";
import type { Transaction } from "@/lib/types";
import { TransactionsService } from "@/services/transactions";

export default function Transactions() {
  const { accounts } = useAccounts();
  const { categories } = useCategories();
  const [createOpen, setCreateOpen] = useState(false);
  const [refreshSignal, setRefreshSignal] = useState(0);

  const refresh = () => setRefreshSignal((signal) => signal + 1);

  const handleSave = async (data: Partial<Transaction>) => {
    if (data.type === "transfer") await TransactionsService.createTransfer(data);
    else await TransactionsService.create(data);
    toast.success(data.type === "transfer" ? "Transfer added" : "Transaction added");
    refresh();
  };

  return (
    <div className="mx-auto w-full max-w-4xl md:px-6 md:pb-6">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <h1 className="text-2xl font-semibold tracking-tight">Transactions</h1>
        <Button onClick={() => setCreateOpen(true)}>
          <Plus /> Add transaction
        </Button>
      </div>

      <TransactionList refreshSignal={refreshSignal} onChanged={refresh} />

      <CreateTransactionDialog
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        accounts={accounts}
        categories={categories}
        onSave={handleSave}
      />
    </div>
  );
}
