import { useEffect, useState } from "react";
import { toast } from "sonner";
import { AmountInput } from "@/components/AmountInput";
import { IconPicker } from "@/components/IconPicker";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Spinner } from "@/components/ui/spinner";
import { useAccounts } from "@/contexts/AccountsContext";
import { useUserSettings } from "@/contexts/UserSettingsContext";
import { useCurrencyFormatter } from "@/hooks/useCurrencyFormatter";
import { accountIcons, accountTypes, currencies } from "@/lib/constants";
import type { Account } from "@/lib/types";
import { AccountsService } from "@/services/accounts";

const initialForm = (account?: Account) => ({
  name: account?.name ?? "",
  type: account?.type ?? "bank",
  icon: account?.icon ?? "🏦",
  description: account?.description ?? "",
  currency: "", // the main one until another is picked
  balance: "",
});

type AccountDialogProps = {
  open: boolean;
  onClose: () => void;
  onSaved: () => void;
  /** The account to edit; a new one is created when left out. */
  account?: Account;
};

export function AccountDialog({ open, onClose, onSaved, account }: AccountDialogProps) {
  const { refreshAccounts } = useAccounts(); // the sidebar's list
  const { settings } = useUserSettings();
  const { parseAmount } = useCurrencyFormatter();
  const [form, setForm] = useState(() => initialForm(account));
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (open) setForm(initialForm(account));
    // Only when it opens: a refresh in the background must not undo typing.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const set = (change: Partial<typeof form>) => setForm((previous) => ({ ...previous, ...change }));

  const currency = form.currency || settings?.defaultCurrency || "USD";
  const startingBalance = form.balance.trim() ? parseAmount(form.balance) : 0;
  const valid = form.name.trim() && !Number.isNaN(startingBalance);
  const types = [...new Set([form.type, ...accountTypes.map((t) => t.code)])].sort();

  const save = async () => {
    if (!valid || saving) return;
    const fields = { name: form.name.trim(), type: form.type, icon: form.icon, description: form.description.trim() };
    setSaving(true);
    try {
      if (account) await AccountsService.update(account._id, fields);
      else await AccountsService.create({ ...fields, currency, startingBalance, isDefault: false });
    } catch (err) {
      console.error("Error saving account:", err);
      toast.error("Could not save the account. Try again.");
      return; // keep the dialog open with what was typed
    } finally {
      setSaving(false);
    }
    toast.success(account ? "Account saved" : "Account added");
    refreshAccounts();
    onSaved();
    onClose();
  };

  return (
    <Dialog open={open} onOpenChange={(next) => !next && onClose()}>
      <DialogContent className="max-h-[95svh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{account ? `Edit ${account.name}` : "Add account"}</DialogTitle>
          <DialogDescription className="sr-only">Name the account and choose its type and icon.</DialogDescription>
        </DialogHeader>

        <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); save(); }}>
          <div className="grid grid-cols-2 gap-3">
            <div className="min-w-0">
              <Label htmlFor="account-name">Name</Label>
              <Input id="account-name" autoComplete="off" maxLength={50} value={form.name} onChange={(e) => set({ name: e.target.value })} />
            </div>
            <div className="min-w-0">
              <Label htmlFor="account-type">Type</Label>
              <Select value={form.type} onValueChange={(type) => set({ type })}>
                <SelectTrigger id="account-type" className="capitalize"><SelectValue /></SelectTrigger>
                <SelectContent>
                  {types.map((type) => <SelectItem key={type} value={type} className="capitalize">{type}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
          </div>

          {/* Fixed after creation: the account's transactions are in this currency. */}
          {!account && (
            <div>
              <div className="grid grid-cols-2 gap-3">
                <div className="min-w-0">
                  <Label htmlFor="account-balance">Balance now</Label>
                  <AmountInput id="account-balance" aria-describedby="account-balance-hint" currency={currency} value={form.balance} onChange={(balance) => set({ balance })} />
                </div>
                <div className="min-w-0">
                  <Label htmlFor="account-currency">Currency</Label>
                  <Select value={currency} onValueChange={(code) => set({ currency: code })}>
                    <SelectTrigger id="account-currency"><SelectValue /></SelectTrigger>
                    <SelectContent>
                      {currencies.map(({ code }) => <SelectItem key={code} value={code}>{code}</SelectItem>)}
                    </SelectContent>
                  </Select>
                </div>
              </div>
              {Number.isNaN(startingBalance) ? (
                <p id="account-balance-hint" role="alert" className="mt-1 text-sm text-destructive">Enter an amount, like 1500 or -200.</p>
              ) : (
                <p id="account-balance-hint" className="mt-1 text-sm text-muted-foreground">Use a minus for money you owe, like on a credit card.</p>
              )}
            </div>
          )}

          <IconPicker icons={accountIcons.map((i) => i.code)} value={form.icon} onChange={(icon) => set({ icon })} />

          <div>
            <Label htmlFor="account-description">Description (optional)</Label>
            <Input id="account-description" autoComplete="off" value={form.description} onChange={(e) => set({ description: e.target.value })} />
          </div>

          <DialogFooter className="gap-2 sm:space-x-0">
            <Button type="button" variant="outline" onClick={onClose}>Cancel</Button>
            <Button type="submit" disabled={!valid || saving}>
              {saving && <Spinner />}
              {account ? "Save" : "Add"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
