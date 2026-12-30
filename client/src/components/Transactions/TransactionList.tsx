import { useCallback, useEffect, useRef, useState } from "react";
import { MoreHorizontal } from "lucide-react";
import { toast } from "sonner";
import { ConfirmDelete } from "@/components/ConfirmDelete";
import { LoadError, type Loadable } from "@/components/Dashboard/DashboardCard";
import { EditTransactionDialog } from "@/components/Transactions/EditTransactionDialog";
import { TransactionRow, TransactionRowsSkeleton } from "@/components/Transactions/TransactionRow";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useCurrencyFormatter } from "@/hooks/useCurrencyFormatter";
import { monthLabel } from "@/lib/date";
import { useCategories } from "@/contexts/CategoriesContext";
import type { Transaction } from "@/lib/types";
import { cn } from "@/lib/utils";
import { TransactionsService } from "@/services/transactions";

const PAGE_SIZE = 20;

/** Every month from `newest` back to `oldest`, both "YYYY-MM". */
const monthsBetween = (newest: string, oldest: string) => {
  const index = (month: string) => Number(month.slice(0, 4)) * 12 + Number(month.slice(5)) - 1;
  return Array.from({ length: index(newest) - index(oldest) + 1 }, (_, i) => {
    const at = index(newest) - i;
    return `${Math.floor(at / 12)}-${String((at % 12) + 1).padStart(2, "0")}`;
  });
};

const monthRange = (month: string) => {
  const [year, number] = month.split("-").map(Number);
  const lastDay = new Date(year!, number!, 0).getDate();
  // Some transactions carry a time of day, so the last day has to run to its end.
  return { startDate: `${month}-01`, endDate: `${month}-${lastDay}T23:59:59.999Z` };
};

type TransactionListProps = {
  /** Only this account's transactions; all accounts when left out. */
  accountId?: string;
  /** Bump to reload the list. */
  refreshSignal: number;
  /** Called after an edit, settle or delete; the parent reloads its balance and bumps refreshSignal. */
  onChanged: () => void;
};

export function TransactionList({ accountId, refreshSignal, onChanged }: TransactionListProps) {
  const { categories } = useCategories();
  const [page, setPage] = useState(1);
  const [categoryId, setCategoryId] = useState("all");
  const [month, setMonth] = useState("all");
  const [months, setMonths] = useState<string[]>([]);
  const { locale } = useCurrencyFormatter();
  const [result, setResult] = useState<Loadable<{ data: Transaction[]; totalPages: number }>>();
  const [loading, setLoading] = useState(true);
  const [editing, setEditing] = useState<Transaction | null>(null);
  const [editOpen, setEditOpen] = useState(false);
  const [deleting, setDeleting] = useState<Transaction | null>(null);
  const [deleteOpen, setDeleteOpen] = useState(false);

  // The old rows stay, dimmed, until the next page arrives.
  const latest = useRef(0);
  const load = useCallback(async () => {
    const request = ++latest.current;
    setLoading(true);
    try {
      const res = await TransactionsService.getAll({
        accountId,
        page,
        limit: PAGE_SIZE,
        categoryId: categoryId === "all" ? undefined : categoryId,
        ...(month === "all" ? {} : monthRange(month)),
      });
      if (request !== latest.current) return;
      // The last row of the last page was deleted.
      if (res.data.length === 0 && page > 1) return setPage(Math.max(1, res.totalPages));
      setResult(res);
    } catch (err) {
      if (request !== latest.current) return;
      console.error("Error loading transactions:", err);
      setResult(null);
    }
    setLoading(false);
  }, [accountId, page, categoryId, month]);

  useEffect(() => {
    load();
  }, [load, refreshSignal]);

  // The list is sorted by date, so its first and last rows give the months to offer.
  useEffect(() => {
    let current = true;
    (async () => {
      const newest = await TransactionsService.getAll({ accountId, limit: 1 });
      if (newest.total === 0) return;
      const oldest = await TransactionsService.getAll({ accountId, limit: 1, page: newest.total });
      if (current) setMonths(monthsBetween(newest.data[0]!.date.slice(0, 7), oldest.data[0]!.date.slice(0, 7)));
    })().catch((err) => console.error("Error loading the months to filter by:", err));
    return () => {
      current = false;
    };
  }, [accountId, refreshSignal]);

  const change = async (action: Promise<unknown>, success: string, failure: string) => {
    try {
      await action;
      toast.success(success);
      onChanged();
    } catch (err) {
      console.error(failure, err);
      toast.error(failure);
    }
  };

  const setSettled = (tx: Transaction, settled: boolean) =>
    change(
      TransactionsService.update(tx._id, { settled }),
      settled ? "Marked as settled" : "Marked as pending",
      "Could not update the transaction. Try again."
    );

  const byFavorite = [...categories].sort((a, b) => Number(b.favorite) - Number(a.favorite) || a.name.localeCompare(b.name));

  return (
    <Card className="min-w-0 p-5" aria-busy={loading}>
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-semibold">{accountId ? "Transactions" : "All accounts"}</h2>
        <div className="grid w-full grid-cols-2 gap-2 sm:flex sm:w-auto">
        <Select
          value={month}
          onValueChange={(value) => {
            setMonth(value);
            setPage(1);
          }}
        >
          <SelectTrigger className="min-w-0 sm:w-44" aria-label="Month">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All months</SelectItem>
            {/* The chosen month stays listed even when its last transaction is deleted. */}
            {(month === "all" || months.includes(month) ? months : [month, ...months]).map((value) => (
              <SelectItem key={value} value={value}>{monthLabel(value, locale)}</SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Select
          value={categoryId}
          onValueChange={(value) => {
            setCategoryId(value);
            setPage(1);
          }}
        >
          <SelectTrigger className="min-w-0 sm:w-44" aria-label="Category">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All categories</SelectItem>
            {byFavorite.map((category) => (
              <SelectItem key={category._id} value={category._id}>
                {category.icon} {category.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        </div>
      </div>

      {result === undefined ? (
        <TransactionRowsSkeleton rows={8} />
      ) : result === null ? (
        <LoadError onRetry={load} />
      ) : result.data.length === 0 ? (
        <p className="py-10 text-center text-sm text-muted-foreground">
          {categoryId === "all" && month === "all" ? "No transactions yet" : "No transactions match these filters"}
        </p>
      ) : (
        <>
          <ul className={cn("divide-y transition-opacity", loading && "opacity-60")}>
            {result.data.map((tx) => (
              <TransactionRow
                key={tx._id}
                transaction={tx}
                showAccount={!accountId}
                actions={
                  <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                      <Button variant="ghost" size="icon" aria-label={`Actions for ${tx.description || tx.categoryId?.name || "transaction"}`}>
                        <MoreHorizontal />
                      </Button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="end">
                      {/* A transfer has two sides that must match, so the API only lets it be deleted whole. */}
                      {!tx.transferId && (
                        <>
                          <DropdownMenuItem onClick={() => setSettled(tx, !tx.settled)}>
                            {tx.settled ? "Mark as pending" : "Mark as settled"}
                          </DropdownMenuItem>
                          <DropdownMenuItem onClick={() => { setEditing(tx); setEditOpen(true); }}>Edit</DropdownMenuItem>
                        </>
                      )}
                      <DropdownMenuItem onClick={() => { setDeleting(tx); setDeleteOpen(true); }}>Delete</DropdownMenuItem>
                    </DropdownMenuContent>
                  </DropdownMenu>
                }
              />
            ))}
          </ul>
          {result.totalPages > 1 && (
            <nav aria-label="Pages" className="mt-4 flex items-center justify-between gap-2 text-sm">
              <Button variant="outline" size="sm" disabled={page <= 1 || loading} onClick={() => setPage(page - 1)}>
                Previous
              </Button>
              <span className="text-muted-foreground tabular-nums">Page {page} of {result.totalPages}</span>
              <Button variant="outline" size="sm" disabled={page >= result.totalPages || loading} onClick={() => setPage(page + 1)}>
                Next
              </Button>
            </nav>
          )}
        </>
      )}

      <EditTransactionDialog
        open={editOpen}
        onClose={() => setEditOpen(false)}
        transaction={editing}
        categories={categories}
        onSave={async (id, data) => {
          await TransactionsService.update(id, data);
          toast.success("Transaction saved");
          onChanged();
        }}
      />
      <ConfirmDelete
        open={deleteOpen}
        onOpenChange={setDeleteOpen}
        title={deleting?.transferId ? "Delete this transfer?" : "Delete this transaction?"}
        description={
          deleting?.transferId
            ? "Both sides of the transfer are deleted, so the balance of the other account changes too."
            : "The account balance is recalculated without it."
        }
        onConfirm={() =>
          deleting && change(TransactionsService.delete(deleting._id), "Deleted", "Could not delete it. Try again.")
        }
      />
    </Card>
  );
}
