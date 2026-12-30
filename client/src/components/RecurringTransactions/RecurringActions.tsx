import { useState } from "react";
import { MoreHorizontal } from "lucide-react";
import { toast } from "sonner";
import { ConfirmDelete } from "@/components/ConfirmDelete";
import { RecurringDialog } from "@/components/RecurringTransactions/RecurringDialog";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { localDateString } from "@/lib/date";
import type { RecurringTransaction } from "@/lib/types";
import { RecurringTransactionsService } from "@/services/recurringTransactions";

type RecurringActionsProps = {
  rule: RecurringTransaction;
  /** Its account or category was deleted. */
  broken: boolean;
  onChanged: () => void;
};

export function RecurringActions({ rule, broken, onChanged }: RecurringActionsProps) {
  const [dialog, setDialog] = useState<"edit" | "resume" | "delete" | null>(null);
  // Kept while the dialog fades out, so its title doesn't change on the way.
  const [resume, setResume] = useState(false);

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

  const openForm = (mode: "edit" | "resume") => {
    setResume(mode === "resume");
    setDialog(mode);
  };

  const toggle = () => {
    // Resuming as is would book everything missed during the pause, or stop
    // again right away, so the form asks first.
    if (!rule.isActive && (broken || rule.nextDueDate.slice(0, 10) < localDateString())) return openForm("resume");
    change(
      RecurringTransactionsService.toggle(rule._id),
      `${rule.name} ${rule.isActive ? "paused" : "resumed"}`,
      "Could not update the recurring transaction. Try again."
    );
  };

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="ghost" size="icon" aria-label={`Actions for ${rule.name}`}>
            <MoreHorizontal />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          <DropdownMenuItem onClick={() => openForm("edit")}>Edit</DropdownMenuItem>
          <DropdownMenuItem onClick={toggle}>{rule.isActive ? "Pause" : "Resume"}</DropdownMenuItem>
          <DropdownMenuItem onClick={() => setDialog("delete")}>Delete</DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>

      <RecurringDialog
        open={dialog === "edit" || dialog === "resume"}
        onClose={() => setDialog(null)}
        onSaved={onChanged}
        rule={rule}
        resume={resume}
      />
      <ConfirmDelete
        open={dialog === "delete"}
        onOpenChange={(open) => !open && setDialog(null)}
        title={`Delete ${rule.name}?`}
        description="Nothing more will be added. Transactions it already added stay."
        onConfirm={() =>
          change(RecurringTransactionsService.delete(rule._id), `${rule.name} deleted`, "Could not delete the recurring transaction. Try again.")
        }
      />
    </>
  );
}
