import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import type { Loadable } from "@/components/Dashboard/DashboardCard";
import { useDisplayCurrency } from "@/hooks/useDisplayCurrency";
import { useOnTransactionAdded } from "@/hooks/useOnTransactionAdded";
import type { Budget } from "@/lib/types";
import { BudgetsService } from "@/services/budgets";

/** Budgets converted to the user's default currency: the active ones, or all of them. */
export function useBudgets(which: "active" | "all") {
  const { currency, loading } = useDisplayCurrency();
  const [budgets, setBudgets] = useState<Loadable<Budget[]>>();

  const latest = useRef(0);
  const load = useCallback(async () => {
    const request = ++latest.current;
    try {
      const data = await (which === "active" ? BudgetsService.getBudgetsByType(currency, "active") : BudgetsService.getAll(currency));
      if (request === latest.current) setBudgets(data);
    } catch (err) {
      if (request !== latest.current) return;
      console.error("Error loading budgets:", err);
      setBudgets((previous) => previous ?? null);
      toast.error("Budgets couldn't be refreshed.", { id: "budgets-load" });
    }
  }, [currency, which]);

  useEffect(() => {
    if (!loading) load();
  }, [load, loading]);
  useOnTransactionAdded(load);

  return { budgets, load };
}
