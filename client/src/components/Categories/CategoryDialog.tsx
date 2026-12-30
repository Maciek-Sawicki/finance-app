import { useEffect, useState } from "react";
import { isAxiosError } from "axios";
import { toast } from "sonner";
import { IconPicker } from "@/components/IconPicker";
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
import { Spinner } from "@/components/ui/spinner";
import { Switch } from "@/components/ui/switch";
import { useCategories } from "@/contexts/CategoriesContext";
import { categoryIcons } from "@/lib/constants";
import type { Category } from "@/lib/types";
import { CategoriesService } from "@/services/categories";

const TYPES = [
  { value: "expense", label: "Expense" },
  { value: "income", label: "Income" },
] as const;

const initialForm = (category?: Category) => ({
  name: category?.name ?? "",
  type: "expense" as "expense" | "income",
  icon: category?.icon ?? "",
  favorite: category?.favorite ?? false,
});

type CategoryDialogProps = {
  open: boolean;
  onClose: () => void;
  /** The category to edit; a new one is created when left out. */
  category?: Category;
};

export function CategoryDialog({ open, onClose, category }: CategoryDialogProps) {
  const { refreshCategories } = useCategories();
  const [form, setForm] = useState(() => initialForm(category));
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (open) setForm(initialForm(category));
  }, [open, category]);

  const set = (change: Partial<typeof form>) => setForm((previous) => ({ ...previous, ...change }));

  const handleSubmit = async () => {
    const { type, ...rest } = { ...form, name: form.name.trim() };
    setSaving(true);
    try {
      if (category) await CategoriesService.update(category._id, rest);
      else await CategoriesService.create({ ...rest, type });
    } catch (err) {
      console.error("Error saving category:", err);
      const taken = isAxiosError(err) && err.response?.status === 409;
      toast.error(taken ? "You already have a category with this name." : "Could not save the category. Try again.");
      return; // keep the dialog open with what was typed
    } finally {
      setSaving(false);
    }
    toast.success(category ? "Category saved" : "Category added");
    refreshCategories();
    onClose();
  };

  return (
    <Dialog open={open} onOpenChange={(next) => !next && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{category ? `Edit ${category.name}` : "Add category"}</DialogTitle>
          <DialogDescription>Categories group your transactions in lists, budgets and reports.</DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          {/* Fixed after creation: its transactions and budgets rely on it. */}
          {!category && (
            <SegmentedControl label="Type" options={TYPES} value={form.type} onChange={(type) => set({ type })} />
          )}
          <div>
            <Label htmlFor="category-name">Name</Label>
            <Input id="category-name" maxLength={50} value={form.name} onChange={(e) => set({ name: e.target.value })} />
          </div>
          <IconPicker icons={categoryIcons.map((i) => i.code)} value={form.icon} onChange={(icon) => set({ icon })} />
          <div className="flex items-center gap-2">
            <Switch id="category-favorite" checked={form.favorite} onCheckedChange={(favorite) => set({ favorite })} />
            <Label htmlFor="category-favorite">Favorite (listed first when you pick a category)</Label>
          </div>
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={onClose}>Cancel</Button>
          <Button onClick={handleSubmit} disabled={!form.name.trim() || !form.icon || saving}>
            {saving && <Spinner />}
            {category ? "Save" : "Add"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
