"use client";

import { useState } from "react";
import { toast } from "sonner";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
import { AmountInput } from "@/components/AmountInput";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useUserSettings } from "@/contexts/UserSettingsContext";
import { useCurrencyFormatter } from "@/hooks/useCurrencyFormatter";
import type { Account } from "@/lib/types";
import { accountTypes, accountIcons, currencies } from "@/lib/constants";
import { Spinner } from "@/components/ui/spinner";

type CreateAccountDialogProps = {
  open: boolean;
  onClose: () => void;
  onSave: (data: Partial<Account>) => Promise<void>;
};

type AccountForm = Partial<Account> & { balanceStr?: string };

export const CreateAccountDialog = ({ open, onClose, onSave }: CreateAccountDialogProps) => {
  const [form, setForm] = useState<AccountForm>({
    name: "",
    description: "",
    type: "",
    icon: "",
    balanceStr: "",
  });

  const { settings } = useUserSettings();
  const currency = form.currency ?? settings?.defaultCurrency ?? "USD";
  const { parseAmount } = useCurrencyFormatter();
  const startingBalance = form.balanceStr ? parseAmount(form.balanceStr) : 0;
  const [saving, setSaving] = useState(false);

  const isFormValid =
    !!form.name &&
    !!form.type &&
    !!form.icon &&
    !isNaN(startingBalance);

  const handleChange = (field: keyof Account | "balanceStr", value: string | number) => {
    setForm((prev) => ({ ...prev, [field]: value }));
  };

  const handleSubmit = async () => {
    if (!form.name || !form.type || !form.icon) {
      alert("Please fill in all required fields (Name, Type, Icon).");
      return;
    }

    const dataToSave: Partial<Account> = {
      name: form.name,
      type: form.type,
      icon: form.icon,
      description: form.description,
      currency,
      startingBalance,
      isDefault: form.isDefault ?? false,
    };

    setSaving(true);
    try {
      await onSave(dataToSave);
    } catch (err) {
      console.error("Error creating account:", err);
      toast.error("Could not create the account. Try again.");
      return; // keep the dialog open with what was typed
    } finally {
      setSaving(false);
    }
    onClose();

    setForm({
      name: "",
      description: "",
      type: "",
      icon: "",
      balanceStr: "",
    });
  };

  return (
    <Dialog open={open} onOpenChange={onClose}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Create New Account</DialogTitle>
          <DialogDescription>
            Fill in the account details below and click Create.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4 py-4">
          <div>
            <Label>Name</Label>
            <Input value={form.name ?? ""} onChange={(e) => handleChange("name", e.target.value)} />
          </div>

          <div>
            <Label>Type</Label>
            <Select value={form.type ?? ""} onValueChange={(v) => handleChange("type", v)}>
              <SelectTrigger>
                <SelectValue placeholder="Select type" />
              </SelectTrigger>
              <SelectContent>
                {accountTypes.map((c) => (
                  <SelectItem key={c.code} value={c.code}>
                    {c.code}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div>
            <Label>Icon</Label>
            <Select value={form.icon ?? ""} onValueChange={(v) => handleChange("icon", v)}>
              <SelectTrigger>
                <SelectValue placeholder="Select icon" />
              </SelectTrigger>
              <SelectContent>
                {accountIcons.map((c) => (
                  <SelectItem key={c.code} value={c.code}>
                    {c.code}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div>
            <Label>Description</Label>
            <Input
              value={form.description ?? ""}
              onChange={(e) => handleChange("description", e.target.value)}
            />
          </div>

          <div>
            <Label>Currency</Label>
            <Select value={currency} onValueChange={(v) => handleChange("currency", v)}>
              <SelectTrigger>
                <SelectValue placeholder="Select currency" />
              </SelectTrigger>
              <SelectContent>
                {currencies.map((c) => (
                  <SelectItem key={c.code} value={c.code}>
                    {c.code}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div>
            <Label htmlFor="account-balance">Starting Balance</Label>
            <AmountInput
              id="account-balance"
              currency={currency}
              value={form.balanceStr ?? ""}
              onChange={(value) => handleChange("balanceStr", value)}
            />
            <p className="mt-1 text-sm text-muted-foreground">
              Use a minus for money you owe, like a credit card or a loan.
            </p>
          </div>
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button onClick={handleSubmit} disabled={!isFormValid || saving}>
            {saving && <Spinner />}
            Create
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};
