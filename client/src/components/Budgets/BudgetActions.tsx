import { useState } from "react";
import { MoreHorizontal } from "lucide-react";
import { toast } from "sonner";
import { BudgetDialog } from "@/components/Budgets/BudgetDialog";
import { ConfirmDelete } from "@/components/ConfirmDelete";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import type { Budget } from "@/lib/types";
import { BudgetsService } from "@/services/budgets";

export function BudgetActions({ budget, onChanged }: { budget: Budget; onChanged: () => void }) {
  const [editOpen, setEditOpen] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const name = budget.categoryId?.name ?? "deleted category";

  const handleDelete = async () => {
    try {
      await BudgetsService.delete(budget._id);
      toast.success("Budget deleted");
      onChanged();
    } catch (err) {
      console.error("Error deleting budget:", err);
      toast.error("Could not delete the budget. Try again.");
    }
  };

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="ghost" size="icon" aria-label={`Actions for ${name} budget`}>
            <MoreHorizontal />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          <DropdownMenuItem onClick={() => setEditOpen(true)}>Edit</DropdownMenuItem>
          <DropdownMenuItem onClick={() => setDeleteOpen(true)}>Delete</DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>

      <BudgetDialog open={editOpen} onClose={() => setEditOpen(false)} onSaved={onChanged} budget={budget} />
      <ConfirmDelete
        open={deleteOpen}
        onOpenChange={setDeleteOpen}
        title={`Delete the ${name} budget?`}
        description={
          budget.type === "recurring" && budget.status === "active"
            ? "It stops repeating. Earlier periods and your transactions stay."
            : "Only this period is deleted. Your transactions stay."
        }
        onConfirm={handleDelete}
      />
    </>
  );
}
