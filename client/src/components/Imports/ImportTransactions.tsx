import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { LoadError, type Loadable } from "@/components/Dashboard/DashboardCard";
import { TransactionRowsSkeleton } from "@/components/Transactions/TransactionRow";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useCategories } from "@/contexts/CategoriesContext";
import { useCurrencyFormatter } from "@/hooks/useCurrencyFormatter";
import { parseLocalDate } from "@/lib/date";
import type { ImportTransaction } from "@/lib/types";
import { cn } from "@/lib/utils";
import { ImportService } from "@/services/imports";

const PAGE = 50;

/** The description without the numbers, which differ on every payment. */
const similarityKey = (tx: ImportTransaction) =>
  `${tx.type}|${(tx.description?.toLowerCase().match(/\p{L}{3,}/gu) ?? []).join(" ")}`;

/** The transactions of one import, each with a category to pick. */
export function ImportTransactions({ importId, currency }: { importId: string; currency?: string }) {
  const { categories } = useCategories();
  const { formatMoney, formatNumber, locale } = useCurrencyFormatter();
  const [transactions, setTransactions] = useState<Loadable<ImportTransaction[]>>();
  const [shown, setShown] = useState(PAGE);

  const load = useCallback(async () => {
    setTransactions(undefined);
    try {
      setTransactions(await ImportService.getImportTransactions(importId));
    } catch (err) {
      console.error("Error loading imported transactions:", err);
      setTransactions(null);
    }
  }, [importId]);

  useEffect(() => {
    load();
  }, [load]);

  const setCategory = async (ids: string[], categoryId: string) => {
    try {
      await ImportService.updateCategories(importId, ids, categoryId);
      setTransactions((previous) => previous?.map((t) => (ids.includes(t._id) ? { ...t, categoryId } : t)));
      return true;
    } catch (err) {
      console.error("Error setting category:", err);
      toast.error("Could not save the category. Try again.");
      return false;
    }
  };

  const pickCategory = async (tx: ImportTransaction, categoryId: string) => {
    if (!(await setCategory([tx._id], categoryId))) return;
    const key = similarityKey(tx);
    const similar = (transactions ?? []).filter((t) => t._id !== tx._id && !t.categoryId && similarityKey(t) === key);
    if (similar.length === 0 || key.endsWith("|")) return;
    const name = categories.find((c) => c._id === categoryId)?.name;
    toast(`${similar.length} more like this without a category`, {
      id: "import-similar",
      duration: 10000,
      action: { label: `Set to ${name}`, onClick: () => setCategory(similar.map((t) => t._id), categoryId) },
    });
  };

  if (transactions === undefined) return <TransactionRowsSkeleton rows={3} />;
  if (transactions === null) return <LoadError onRetry={load} />;
  if (transactions.length === 0) return <p className="py-4 text-sm text-muted-foreground">No transactions from this file are left.</p>;

  return (
    <div className="@container">
      <ul className="divide-y">
        {transactions.slice(0, shown).map((tx) => (
          <li key={tx._id} className="grid grid-cols-[1fr_auto] items-center gap-x-3 gap-y-2 py-2.5 text-sm @lg:grid-cols-[1fr_auto_11rem]">
            <div className="min-w-0">
              <p className="truncate font-medium">{tx.description || "No description"}</p>
              <p className="text-xs text-muted-foreground">
                {parseLocalDate(tx.date).toLocaleDateString(locale, { day: "numeric", month: "short", year: "numeric" })}
              </p>
            </div>
            <span className={cn("font-semibold whitespace-nowrap tabular-nums", tx.type === "income" && "text-positive")}>
              {tx.type === "income" ? "+" : "−"}{currency ? formatMoney(tx.amount, currency) : formatNumber(tx.amount)}
            </span>
            <div className="col-span-2 @lg:col-span-1">
              <Select value={tx.categoryId ?? ""} onValueChange={(categoryId) => pickCategory(tx, categoryId)}>
                <SelectTrigger aria-label={`Category of ${tx.description || "transaction"}`}><SelectValue placeholder="Uncategorized" /></SelectTrigger>
                <SelectContent>
                  {categories
                    .filter((c) => c.type === tx.type)
                    .sort((a, b) => Number(b.favorite) - Number(a.favorite))
                    .map((c) => <SelectItem key={c._id} value={c._id}>{c.icon} {c.name}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
          </li>
        ))}
      </ul>
      {transactions.length > shown && (
        <Button variant="ghost" className="my-2 w-full" onClick={() => setShown(shown + PAGE)}>
          Show more ({transactions.length - shown})
        </Button>
      )}
    </div>
  );
}
