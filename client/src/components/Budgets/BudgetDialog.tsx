import { useEffect, useState } from "react";
import { toast } from "sonner";
import { AmountInput } from "@/components/AmountInput";
import { DateField } from "@/components/DateField";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Spinner } from "@/components/ui/spinner";
import { useCategories } from "@/contexts/CategoriesContext";
import { useUserSettings } from "@/contexts/UserSettingsContext";
import { useCurrencyFormatter } from "@/hooks/useCurrencyFormatter";
import { currencies } from "@/lib/constants";
import { localDateString } from "@/lib/date";
import type { Budget } from "@/lib/types";
import { BudgetsService } from "@/services/budgets";

const REPEATS = {
  weekly: "Every week",
  monthly: "Every month",
  quarterly: "Every quarter",
  yearly: "Every year",
  never: "Doesn't repeat",
} as const;
type Repeats = keyof typeof REPEATS;

/** First day of the week, month, quarter or year we are in, so a new budget covers today. */
const currentPeriodStart = (repeats: Repeats, today = new Date()) => {
  const [year, month, day] = [today.getFullYear(), today.getMonth(), today.getDate()];
  if (repeats === "weekly") return localDateString(new Date(year, month, day - ((today.getDay() + 6) % 7))); // Monday
  if (repeats === "quarterly") return localDateString(new Date(year, month - (month % 3), 1));
  if (repeats === "yearly") return localDateString(new Date(year, 0, 1));
  return localDateString(new Date(year, month, 1));
};

const initialForm = (budget: Budget | undefined, defaultCurrency: string, amount: string) => {
  const today = new Date();
  return {
    categoryId: "",
    amount,
    currency: budget?.currency ?? defaultCurrency,
    repeats: (budget ? (budget.recurrencePeriod ?? "never") : "monthly") as Repeats,
    startDate: budget?.startDate.slice(0, 10) ?? currentPeriodStart("monthly"),
    endDate: budget?.endDate.slice(0, 10) ?? localDateString(new Date(today.getFullYear(), today.getMonth() + 1, 0)),
    carryOver: budget?.carryOver ?? false,
  };
};

type BudgetDialogProps = {
  open: boolean;
  onClose: () => void;
  onSaved: () => void;
  /** The budget to edit; a new one is created when left out. */
  budget?: Budget;
};

export function BudgetDialog({ open, onClose, onSaved, budget }: BudgetDialogProps) {
  const { categories } = useCategories();
  const { settings } = useUserSettings();
  const defaultCurrency = settings?.defaultCurrency ?? "USD";
  const { parseAmount, toAmountText } = useCurrencyFormatter();
  const savedAmount = budget ? toAmountText(budget.amount, budget.currency) : "";
  const [form, setForm] = useState(() => initialForm(budget, defaultCurrency, savedAmount));
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (open) setForm(initialForm(budget, defaultCurrency, savedAmount));
  }, [open, budget, defaultCurrency, savedAmount]);

  const set = (change: Partial<typeof form>) => setForm((previous) => ({ ...previous, ...change }));

  const recurring = form.repeats !== "never";
  const datesValid = recurring || form.endDate >= form.startDate;
  const valid = (budget || form.categoryId) && parseAmount(form.amount) > 0 && datesValid;

  const handleSubmit = async () => {
    // The API works out a repeating budget's end date itself, and allows carry-over only there.
    const data = {
      amount: parseAmount(form.amount),
      currency: form.currency,
      startDate: form.startDate,
      ...(form.repeats === "never"
        ? { type: "fixed" as const, recurrencePeriod: null, endDate: form.endDate, carryOver: false }
        : { type: "recurring" as const, recurrencePeriod: form.repeats, carryOver: form.carryOver }),
    };
    setSaving(true);
    try {
      if (budget) await BudgetsService.update(budget._id, data);
      else await BudgetsService.create({ ...data, categoryId: form.categoryId });
    } catch (err) {
      console.error("Error saving budget:", err);
      toast.error("Could not save the budget. Try again.");
      return; // keep the dialog open with what was typed
    } finally {
      setSaving(false);
    }
    toast.success(budget ? "Budget saved" : "Budget added");
    onSaved();
    onClose();
  };

  return (
    <Dialog open={open} onOpenChange={(next) => !next && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{budget ? `Edit ${budget.categoryId?.name ?? "budget"}` : "Add budget"}</DialogTitle>
          <DialogDescription>
            {budget
              ? "Changes apply to this period and the ones created after it."
              : "Set how much you want to spend in a category."}
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          {/* The API doesn't move a budget to another category. */}
          {!budget && (
            <div>
              <Label htmlFor="budget-category">Category</Label>
              <Select value={form.categoryId} onValueChange={(categoryId) => set({ categoryId })}>
                <SelectTrigger id="budget-category">
                  <SelectValue placeholder="Select category" />
                </SelectTrigger>
                <SelectContent>
                  {categories.filter((c) => c.type === "expense").map((c) => (
                    <SelectItem key={c._id} value={c._id}>
                      {c.icon} {c.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          )}

          <div className="grid grid-cols-[1fr_7rem] gap-3">
            <div>
              <Label htmlFor="budget-amount">Limit</Label>
              <AmountInput id="budget-amount" currency={form.currency} value={form.amount} onChange={(amount) => set({ amount })} />
            </div>
            <div>
              <Label htmlFor="budget-currency">Currency</Label>
              <Select value={form.currency} onValueChange={(currency) => set({ currency })}>
                <SelectTrigger id="budget-currency">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {currencies.map((c) => <SelectItem key={c.code} value={c.code}>{c.code}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
          </div>

          <div>
            <Label htmlFor="budget-repeats">Repeats</Label>
            <Select value={form.repeats} onValueChange={(value) => {
                const repeats = value as Repeats;
                set(budget ? { repeats } : { repeats, startDate: currentPeriodStart(repeats) });
              }}>
              <SelectTrigger id="budget-repeats">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {Object.entries(REPEATS).map(([value, label]) => <SelectItem key={value} value={value}>{label}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <DateField id="budget-start" label="Starts" value={form.startDate} onChange={(startDate) => set({ startDate })} />
            {!recurring && (
              <DateField id="budget-end" label="Ends" value={form.endDate} onChange={(endDate) => set({ endDate })} />
            )}
          </div>
          {!datesValid && <p role="alert" className="text-sm text-destructive">The end date is before the start date.</p>}

          {recurring && (
            <div className="flex items-start gap-2">
              <Checkbox
                id="budget-carry"
                className="mt-0.5"
                checked={form.carryOver}
                onCheckedChange={(checked) => set({ carryOver: checked === true })}
              />
              <Label htmlFor="budget-carry" className="leading-normal">Add unspent money to the next period</Label>
            </div>
          )}
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={onClose}>Cancel</Button>
          <Button onClick={handleSubmit} disabled={!valid || saving}>
            {saving && <Spinner />}
            {budget ? "Save" : "Add"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
