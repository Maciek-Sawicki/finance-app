import { useEffect, useState } from "react";
import { toast } from "sonner";
import { AmountInput } from "@/components/AmountInput";
import { DateField } from "@/components/DateField";
import { SegmentedControl } from "@/components/SegmentedControl";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Spinner } from "@/components/ui/spinner";
import { Switch } from "@/components/ui/switch";
import { useAccounts } from "@/contexts/AccountsContext";
import { useCategories } from "@/contexts/CategoriesContext";
import { useCurrencyFormatter } from "@/hooks/useCurrencyFormatter";
import { localDateString } from "@/lib/date";
import { FREQUENCIES, WEEKDAYS, WEEKS_OF_MONTH } from "@/lib/recurring";
import type { Account, Category, CustomInterval, RecurringFrequency, RecurringTransaction } from "@/lib/types";
import { RecurringTransactionsService } from "@/services/recurringTransactions";

const TYPES = [
  { value: "expense", label: "Expense" },
  { value: "income", label: "Income" },
] as const;

const CUSTOM_KINDS = {
  everyXDays: "Every few days",
  everyXWeeks: "Every few weeks",
  everyXMonths: "Every few months",
  dayOfMonth: "On a day of the month",
  weekday: "On a weekday of the month",
} as const;
type CustomKind = keyof typeof CUSTOM_KINDS;

const NUMBER_LABELS = {
  everyXDays: "Days between",
  everyXWeeks: "Weeks between",
  everyXMonths: "Months between",
  dayOfMonth: "Day (1–31)",
} as const;

const initialForm = (rule: RecurringTransaction | undefined, accounts: Account[], categories: Category[], amount: string) => {
  const interval = rule?.customInterval ?? {};
  const kind = (["everyXDays", "everyXWeeks", "everyXMonths", "dayOfMonth"] as const).find((k) => interval[k]);
  const category = categories.find((c) => c._id === rule?.categoryId);
  return {
    type: (category?.type === "income" ? "income" : "expense") as "expense" | "income",
    name: rule?.name ?? "",
    amount,
    // A deleted account or category is left empty, so another one has to be picked.
    accountId: accounts.find((a) => a._id === rule?.accountId)?._id ?? "",
    categoryId: category?._id ?? "",
    frequency: (rule?.frequency ?? "monthly") as RecurringFrequency,
    kind: (kind ?? (interval.dayOfWeek ? "weekday" : "everyXDays")) as CustomKind,
    number: String((kind && interval[kind]) ?? ""),
    weekOfMonth: interval.weekOfMonth ?? "First",
    dayOfWeek: interval.dayOfWeek ?? "Monday",
    nextDueDate: rule?.nextDueDate.slice(0, 10) ?? localDateString(),
    settled: rule?.settled ?? true,
  };
};

type RecurringDialogProps = {
  open: boolean;
  onClose: () => void;
  onSaved: () => void;
  /** The rule to edit; a new one is created when left out. */
  rule?: RecurringTransaction;
  /** Saving also switches a paused rule back on. */
  resume?: boolean;
};

export function RecurringDialog({ open, onClose, onSaved, rule, resume = false }: RecurringDialogProps) {
  const { accounts } = useAccounts();
  const { categories } = useCategories();
  const { parseAmount, toAmountText } = useCurrencyFormatter();
  const startForm = () => {
    const currency = accounts.find((a) => a._id === rule?.accountId)?.currency ?? "USD";
    return initialForm(rule, accounts, categories, rule ? toAmountText(rule.amount, currency) : "");
  };
  const [form, setForm] = useState(startForm);
  const [saving, setSaving] = useState(false);

  // Only when it opens: a refresh in the background must not undo typing.
  useEffect(() => {
    if (open) setForm(startForm());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const set = (change: Partial<typeof form>) => setForm((previous) => ({ ...previous, ...change }));

  const custom = form.frequency === "custom";
  const number = Number(form.number);
  const numberValid = Number.isInteger(number) && number >= 1 && (form.kind !== "dayOfMonth" || number <= 31);
  const valid =
    form.name.trim() && form.accountId && form.categoryId && parseAmount(form.amount) > 0 &&
    (!custom || form.kind === "weekday" || numberValid);
  const booksMissed = form.nextDueDate < localDateString() && (!rule || rule.isActive || resume);
  const currency = accounts.find((a) => a._id === form.accountId)?.currency;

  const handleSubmit = async () => {
    const customInterval: CustomInterval =
      form.kind === "weekday" ? { dayOfWeek: form.dayOfWeek, weekOfMonth: form.weekOfMonth } : { [form.kind]: number };
    const data = {
      name: form.name.trim(),
      amount: parseAmount(form.amount),
      accountId: form.accountId,
      categoryId: form.categoryId,
      frequency: form.frequency,
      settled: form.settled,
      ...(custom && { customInterval }),
      // Left out when unchanged: the server may have booked it since the page
      // loaded, and sending the old date back would book it again.
      ...(form.nextDueDate !== rule?.nextDueDate.slice(0, 10) && { nextDueDate: form.nextDueDate }),
      ...(resume && { isActive: true }),
    };
    setSaving(true);
    try {
      if (rule) await RecurringTransactionsService.update(rule._id, data);
      else await RecurringTransactionsService.create(data);
    } catch (err) {
      console.error("Error saving recurring transaction:", err);
      toast.error("Could not save the recurring transaction. Try again.");
      return; // keep the dialog open with what was typed
    } finally {
      setSaving(false);
    }
    toast.success(resume ? `${data.name} resumed` : rule ? "Recurring transaction saved" : "Recurring transaction added");
    onSaved();
    onClose();
  };

  return (
    <Dialog open={open} onOpenChange={(next) => !next && onClose()}>
      <DialogContent className="max-h-[95svh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{rule ? `${resume ? "Resume" : "Edit"} ${rule.name}` : "Add recurring transaction"}</DialogTitle>
          <DialogDescription>
            {rule ? "Transactions already added don't change." : "It's added to your transactions on every due date."}
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          <SegmentedControl
            label="Type"
            options={TYPES}
            value={form.type}
            onChange={(type) => type !== form.type && set({ type, categoryId: "" })}
          />
          <div>
            <Label htmlFor="recurring-name">Name</Label>
            <Input id="recurring-name" value={form.name} onChange={(e) => set({ name: e.target.value })} />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <Label htmlFor="recurring-amount">Amount{currency && ` (${currency})`}</Label>
              <AmountInput id="recurring-amount" currency={currency} value={form.amount} onChange={(amount) => set({ amount })} />
            </div>
            <div className="min-w-0">
              <Label htmlFor="recurring-account">Account</Label>
              <Select value={form.accountId} onValueChange={(accountId) => set({ accountId })}>
                <SelectTrigger id="recurring-account"><SelectValue placeholder="Select" /></SelectTrigger>
                <SelectContent>
                  {accounts.map((a) => <SelectItem key={a._id} value={a._id}>{a.name} ({a.currency})</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
          </div>
          <div>
            <Label htmlFor="recurring-category">Category</Label>
            <Select value={form.categoryId} onValueChange={(categoryId) => set({ categoryId })}>
              <SelectTrigger id="recurring-category"><SelectValue placeholder="Select category" /></SelectTrigger>
              <SelectContent>
                {categories
                  .filter((c) => c.type === form.type)
                  .sort((a, b) => Number(b.favorite) - Number(a.favorite))
                  .map((c) => <SelectItem key={c._id} value={c._id}>{c.icon} {c.name}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="min-w-0">
              <Label htmlFor="recurring-frequency">Repeats</Label>
              <Select value={form.frequency} onValueChange={(value) => set({ frequency: value as RecurringFrequency })}>
                <SelectTrigger id="recurring-frequency"><SelectValue /></SelectTrigger>
                <SelectContent>
                  {Object.entries(FREQUENCIES).map(([value, label]) => <SelectItem key={value} value={value}>{label}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
            <DateField
              id="recurring-date"
              label={rule ? "Next date" : "First date"}
              value={form.nextDueDate}
              onChange={(nextDueDate) => set({ nextDueDate })}
            />
          </div>
          {custom && (
            <div className="grid grid-cols-2 gap-3">
              <div className={form.kind === "weekday" ? "col-span-2" : "min-w-0"}>
                <Label htmlFor="recurring-kind">How</Label>
                <Select value={form.kind} onValueChange={(kind) => set({ kind: kind as CustomKind })}>
                  <SelectTrigger id="recurring-kind"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {Object.entries(CUSTOM_KINDS).map(([value, label]) => <SelectItem key={value} value={value}>{label}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
              {form.kind === "weekday" ? (
                <>
                  <Select value={form.weekOfMonth} onValueChange={(weekOfMonth) => set({ weekOfMonth })}>
                    <SelectTrigger aria-label="Week of the month"><SelectValue /></SelectTrigger>
                    <SelectContent>{WEEKS_OF_MONTH.map((w) => <SelectItem key={w} value={w}>{w}</SelectItem>)}</SelectContent>
                  </Select>
                  <Select value={form.dayOfWeek} onValueChange={(dayOfWeek) => set({ dayOfWeek })}>
                    <SelectTrigger aria-label="Weekday"><SelectValue /></SelectTrigger>
                    <SelectContent>{WEEKDAYS.map((d) => <SelectItem key={d} value={d}>{d}</SelectItem>)}</SelectContent>
                  </Select>
                </>
              ) : (
                <div>
                  <Label htmlFor="recurring-number">{NUMBER_LABELS[form.kind]}</Label>
                  <Input
                    id="recurring-number"
                    type="number"
                    min="1"
                    max={form.kind === "dayOfMonth" ? 31 : undefined}
                    inputMode="numeric"
                    value={form.number}
                    onChange={(e) => set({ number: e.target.value })}
                  />
                </div>
              )}
            </div>
          )}
          {booksMissed && (
            <p role="status" className="text-sm text-muted-foreground">
              This date has passed. Everything due since then will be added too.
            </p>
          )}

          <div className="flex items-start gap-2">
            <Switch id="recurring-settled" checked={form.settled} onCheckedChange={(settled) => set({ settled })} />
            <Label htmlFor="recurring-settled" className="leading-normal">
              Settled (turn off to add it as pending, without changing your balance)
            </Label>
          </div>
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={onClose}>Cancel</Button>
          <Button onClick={handleSubmit} disabled={!valid || saving}>
            {saving && <Spinner />}
            {resume ? "Resume" : rule ? "Save" : "Add"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
