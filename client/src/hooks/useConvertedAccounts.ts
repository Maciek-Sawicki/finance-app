import { useCallback, useEffect, useRef, useState } from "react";
import { isAxiosError } from "axios";
import { toast } from "sonner";
import type { Loadable } from "@/components/Dashboard/DashboardCard";
import { useOnTransactionAdded } from "@/hooks/useOnTransactionAdded";
import type { Account } from "@/lib/types";
import { AccountsService } from "@/services/accounts";

/** Accounts with balances converted to `currency`; waits while `skip` is true. */
export function useConvertedAccounts(currency: string, skip: boolean) {
  const [accounts, setAccounts] = useState<Loadable<Account[]>>();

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
    if (!skip) load();
  }, [load, skip]);
  useOnTransactionAdded(load);

  return { accounts, load };
}
