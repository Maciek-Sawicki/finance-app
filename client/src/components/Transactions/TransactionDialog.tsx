import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { toast } from "sonner";
import { AmountInput } from "@/components/AmountInput";
import { DateField } from "@/components/DateField";
import { SegmentedControl } from "@/components/SegmentedControl";
import { CategoryChips } from "@/components/Transactions/CategoryChips";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Spinner } from "@/components/ui/spinner";
import { Switch } from "@/components/ui/switch";
import { useAccounts } from "@/contexts/AccountsContext";
import { useCategories } from "@/contexts/CategoriesContext";
import { useCurrencyFormatter } from "@/hooks/useCurrencyFormatter";
import { localDateString } from "@/lib/date";
import type { Transaction } from "@/lib/types";
import { RatesService } from "@/services/rates";
import { TransactionsService } from "@/services/transactions";

const TYPES = [
  { value: "expense", label: "Expense" },
  { value: "income", label: "Income" },
  { value: "transfer", label: "Transfer" },
] as const;
type FormType = (typeof TYPES)[number]["value"];

const DAYS = [
  { value: "today", label: "Today" },
  { value: "yesterday", label: "Yesterday" },
  { value: "other", label: "Other" },
] as const;

const LAST_ACCOUNT_KEY = "last-account";
const HISTORY = 100; // recent transactions that order the categories and complete descriptions

const dayBefore = (today = new Date()) => localDateString(new Date(today.getFullYear(), today.getMonth(), today.getDate() - 1));

const emptyEntry = { amount: "", received: "", categoryId: "", autoCategory: false, description: "", settled: true, exclude: false };

type TransactionDialogProps = {
  open: boolean;
  onClose: () => void;
  /** After saving or undoing, so the page behind can reload. */
  onChanged: () => void;
  /** The account whose page is open; otherwise the last used one is preselected. */
  pageAccountId?: string;
  /** The transaction to edit, never a transfer; a new one is added when left out. */
  transaction?: Transaction | null;
};

export function TransactionDialog({ open, onClose, onChanged, pageAccountId, transaction }: TransactionDialogProps) {
  const { accounts } = useAccounts();
  const { categories } = useCategories();
  const { formatMoney, parseAmount, toAmountText } = useCurrencyFormatter();
  const [type, setType] = useState<FormType>("expense");
  const [entry, setEntry] = useState(emptyEntry);
  const [pickedAccount, setPickedAccount] = useState("");
  const [toAccountId, setToAccountId] = useState("");
  const [day, setDay] = useState<(typeof DAYS)[number]["value"]>("today");
  const [otherDate, setOtherDate] = useState(localDateString);
  const [showOptions, setShowOptions] = useState(false);
  const [history, setHistory] = useState<Transaction[]>([]);
  const [estimate, setEstimate] = useState<number | null>(null);
  const [saving, setSaving] = useState(false);
  const amountRef = useRef<HTMLInputElement>(null);

  const set = (change: Partial<typeof entry>) => setEntry((previous) => ({ ...previous, ...change }));

  useEffect(() => {
    if (!open) return;
    const date = transaction?.date.slice(0, 10) ?? localDateString();
    setType(transaction?.type === "income" ? "income" : "expense");
    setEntry(
      transaction
        ? {
            ...emptyEntry,
            amount: toAmountText(transaction.amount, transaction.accountId?.currency ?? "USD"),
            categoryId: transaction.categoryId?._id ?? "",
            description: transaction.description ?? "",
            settled: transaction.settled,
            exclude: transaction.exclude ?? false,
          }
        : emptyEntry
    );
    setPickedAccount(transaction?.accountId?._id ?? "");
    setToAccountId("");
    setDay(date === localDateString() ? "today" : date === dayBefore() ? "yesterday" : "other");
    setOtherDate(date);
    setShowOptions(Boolean(transaction && (!transaction.settled || transaction.exclude)));
    // Only makes the form quicker to fill in, so it works without it.
    TransactionsService.getLastTransactions(HISTORY)
      .then((data) => setHistory(data.filter((t) => !t.transferId)))
      .catch((err) => console.error("Error loading recent transactions:", err));
    // Only when it opens: a refresh in the background must not undo typing.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const account = transaction
    ? accounts.find((a) => a._id === pickedAccount)
    : [pickedAccount, pageAccountId, localStorage.getItem(LAST_ACCOUNT_KEY)].map((id) => accounts.find((a) => a._id === id)).find(Boolean) ??
      accounts.find((a) => a.isDefault) ??
      accounts[0];
  const toAccount = accounts.find((a) => a._id === toAccountId && a._id !== account?._id);
  const amount = parseAmount(entry.amount);
  const received = parseAmount(entry.received);
  const converts = type === "transfer" && account && toAccount && account.currency !== toAccount.currency;

  const [from, to] = converts ? [account.currency, toAccount.currency] : [];
  useEffect(() => {
    setEstimate(null);
    if (!from || !to || !(amount > 0)) return;
    let current = true;
    RatesService.convert(amount, from, to)
      .then((value) => current && setEstimate(value))
      .catch((err) => console.error("Error converting:", err));
    return () => {
      current = false;
    };
  }, [from, to, amount]);

  const uses = new Map<string, number>();
  for (const { categoryId } of history) if (categoryId) uses.set(categoryId._id, (uses.get(categoryId._id) ?? 0) + 1);
  const likelyFirst = categories
    .filter((c) => c.type === type)
    .sort((a, b) => Number(b.favorite) - Number(a.favorite) || (uses.get(b._id) ?? 0) - (uses.get(a._id) ?? 0));
  const descriptions = [...new Set(history.filter((t) => t.type === type && t.description).map((t) => t.description!))];

  // An imported transaction may still have no category; it can be edited without picking one.
  const categoryOptional = transaction && !transaction.categoryId && transaction.type === type;
  const valid =
    amount > 0 && account &&
    (type === "transfer" ? toAccount && (!entry.received || received > 0) : entry.categoryId || categoryOptional);

  // A description used before brings its category along, unless one was picked by hand.
  const changeDescription = (description: string) => {
    if (type === "transfer" || (entry.categoryId && !entry.autoCategory)) return set({ description });
    const typed = description.trim().toLowerCase();
    const past = history.find((t) => t.type === type && t.categoryId && t.description?.toLowerCase() === typed);
    const known = typed && past && likelyFirst.some((c) => c._id === past.categoryId!._id);
    set({ description, categoryId: known ? past.categoryId!._id : "", autoCategory: Boolean(known) });
  };

  const save = async (another: boolean) => {
    if (!valid || saving) return;
    const date = day === "today" ? localDateString() : day === "yesterday" ? dayBefore() : otherDate;
    const description = entry.description.trim();
    const fields = { amount, description, date, accountId: account._id, settled: entry.settled, exclude: entry.exclude };
    setSaving(true);
    let id = "";
    try {
      if (transaction) {
        await TransactionsService.update(transaction._id, { ...fields, type, ...(entry.categoryId && { categoryId: entry.categoryId }) });
      } else {
        id =
          type === "transfer"
            ? await TransactionsService.createTransfer({
                fromAccountId: account._id,
                toAccountId: toAccount!._id,
                amount,
                // Left out, the server converts at its own rate.
                ...(converts && entry.received && { toAmount: received }),
                description,
                date,
              })
            : await TransactionsService.create({ ...fields, type, categoryId: entry.categoryId });
      }
    } catch (err) {
      console.error("Error saving transaction:", err);
      toast.error(transaction ? "Could not save it. Try again." : "Could not add it. Try again.");
      return; // keep the dialog open with what was typed
    } finally {
      setSaving(false);
    }

    onChanged();
    if (transaction) {
      toast.success("Transaction saved");
      return onClose();
    }
    localStorage.setItem(LAST_ACCOUNT_KEY, account._id);
    toast.success(`${type === "transfer" ? "Transfer" : type === "income" ? "Income" : "Expense"} of ${formatMoney(amount, account.currency)} added`, {
      action: {
        label: "Undo",
        onClick: async () => {
          try {
            await TransactionsService.delete(id);
            onChanged();
          } catch (err) {
            console.error("Error undoing:", err);
            toast.error("Could not undo it. Delete it from the list.");
          }
        },
      },
    });
    if (!another) return onClose();
    setEntry(emptyEntry); // type, account and date stay for the next one
    amountRef.current?.focus();
  };

  const accountSelect = (id: string, label: string, value: string, onChange: (value: string) => void, exclude?: string) => (
    <div className="min-w-0">
      <Label htmlFor={id}>{label}</Label>
      <Select value={value} onValueChange={onChange}>
        <SelectTrigger id={id}><SelectValue placeholder="Select account" /></SelectTrigger>
        <SelectContent>
          {accounts.filter((a) => a._id !== exclude).map((a) => (
            <SelectItem key={a._id} value={a._id}>{a.name} ({a.currency})</SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );

  return (
    <Dialog open={open} onOpenChange={(next) => !next && onClose()}>
      {/* At the top on phones, where the keyboard covers the lower half. */}
      <DialogContent
        className="max-h-[95svh] overflow-y-auto max-sm:top-0 max-sm:translate-y-0"
        onOpenAutoFocus={(e) => {
          e.preventDefault();
          amountRef.current?.focus();
        }}
      >
        <DialogHeader>
          <DialogTitle>{transaction ? "Edit transaction" : "Add transaction"}</DialogTitle>
          <DialogDescription className="sr-only">Enter the amount and pick a category.</DialogDescription>
        </DialogHeader>

        {accounts.length === 0 && (
          <p className="text-sm">
            A transaction belongs to an account. <Link to="/accounts" onClick={onClose} className="font-medium text-primary underline-offset-4 hover:underline">Add your first account</Link>.
          </p>
        )}

        <form
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            save(false);
          }}
        >
          <SegmentedControl
            label="Type"
            options={transaction ? TYPES.filter((t) => t.value !== "transfer") : TYPES}
            value={type}
            onChange={(next) => {
              if (next === type) return;
              setType(next);
              set({ categoryId: "", autoCategory: false }); // income and expenses have separate categories
            }}
          />

          <div className="flex items-baseline gap-2 border-b pb-1 transition-colors focus-within:border-primary">
            <AmountInput
              plain
              ref={amountRef}
              aria-label="Amount"
              currency={account?.currency}
              value={entry.amount}
              onChange={(value) => set({ amount: value })}
              className="w-full min-w-0 bg-transparent text-4xl font-semibold tracking-tight tabular-nums outline-none placeholder:text-muted-foreground/50"
            />
            <span className="text-lg text-muted-foreground">{account?.currency}</span>
          </div>
          {entry.amount && !(amount > 0) && <p role="alert" className="text-sm text-destructive">Enter an amount above zero.</p>}

          {type === "transfer" ? (
            <>
              <div className="grid grid-cols-2 gap-3">
                {accountSelect("add-from", "From", account?._id ?? "", setPickedAccount)}
                {accountSelect("add-to", "To", toAccount?._id ?? "", setToAccountId, account?._id)}
              </div>
              {converts && (
                <div>
                  <Label htmlFor="add-received">Received ({toAccount.currency})</Label>
                  <AmountInput
                    id="add-received"
                    currency={toAccount.currency}
                    placeholder={estimate === null ? "At today's rate" : `About ${formatMoney(estimate, toAccount.currency)}`}
                    value={entry.received}
                    onChange={(value) => set({ received: value })}
                  />
                </div>
              )}
            </>
          ) : (
            <CategoryChips
              key={type}
              categories={likelyFirst}
              value={entry.categoryId}
              onChange={(categoryId) => set({ categoryId, autoCategory: false })}
            />
          )}

          <div>
            <Label htmlFor="add-description">Description (optional)</Label>
            <Input
              id="add-description"
              autoComplete="off"
              list="add-descriptions"
              value={entry.description}
              onChange={(e) => changeDescription(e.target.value)}
            />
            <datalist id="add-descriptions">
              {type !== "transfer" && descriptions.map((d) => <option key={d} value={d} />)}
            </datalist>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <p className="text-sm font-medium">Date</p>
              <SegmentedControl label="Date" options={DAYS} value={day} onChange={setDay} />
              {day === "other" && <div className="mt-2"><DateField id="add-date" label="Day" value={otherDate} onChange={setOtherDate} /></div>}
            </div>
            {type !== "transfer" && accountSelect("add-account", "Account", account?._id ?? "", setPickedAccount)}
          </div>

          {type !== "transfer" &&
            (showOptions ? (
              <div className="space-y-3">
                <div className="flex items-start gap-2">
                  <Switch id="add-settled" checked={entry.settled} onCheckedChange={(settled) => set({ settled })} />
                  <Label htmlFor="add-settled" className="leading-normal">Settled (turn off if the money hasn't moved yet)</Label>
                </div>
                <div className="flex items-start gap-2">
                  <Switch id="add-exclude" checked={entry.exclude} onCheckedChange={(exclude) => set({ exclude })} />
                  <Label htmlFor="add-exclude" className="leading-normal">Leave out of reports (still changes the balance)</Label>
                </div>
              </div>
            ) : (
              <Button type="button" variant="ghost" size="sm" className="-ml-2 text-muted-foreground" onClick={() => setShowOptions(true)}>
                More options
              </Button>
            ))}

          <DialogFooter className="flex-row gap-2 max-sm:*:flex-1 sm:space-x-0">
            {!transaction && (
              <Button type="button" variant="outline" disabled={!valid || saving} onClick={() => save(true)}>
                Add and next
              </Button>
            )}
            <Button type="submit" disabled={!valid || saving}>
              {saving && <Spinner />}
              {transaction ? "Save" : "Add"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
