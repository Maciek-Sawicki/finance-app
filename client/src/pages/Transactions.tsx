"use client";

import { useState } from "react";
import { TransactionList } from "@/components/Transactions/TransactionList";
import { useOnTransactionAdded } from "@/hooks/useOnTransactionAdded";

export default function Transactions() {
  const [refreshSignal, setRefreshSignal] = useState(0);

  const refresh = () => setRefreshSignal((signal) => signal + 1);
  useOnTransactionAdded(refresh);

  return (
    <div className="mx-auto w-full max-w-4xl md:px-6 md:pb-6">
      <h1 className="mb-4 text-2xl font-semibold tracking-tight">Transactions</h1>

      <TransactionList refreshSignal={refreshSignal} onChanged={refresh} />
    </div>
  );
}
