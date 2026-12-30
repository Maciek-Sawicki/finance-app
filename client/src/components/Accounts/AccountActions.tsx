import { useState } from "react";
import { MoreHorizontal } from "lucide-react";
import { toast } from "sonner";
import { EditAccountDialog } from "@/components/Accounts/EditAccountDialog";
import { ConfirmDelete } from "@/components/ConfirmDelete";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { useAccounts } from "@/contexts/AccountsContext";
import type { Account } from "@/lib/types";
import { AccountsService } from "@/services/accounts";

type AccountActionsProps = { account: Account; onChanged: () => void; onDeleted: () => void };

export function AccountActions({ account, onChanged, onDeleted }: AccountActionsProps) {
  const { refreshAccounts } = useAccounts(); // the sidebar's list
  const [editOpen, setEditOpen] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);

  const change = async (action: Promise<unknown>, success: string, failure: string, done: () => void) => {
    try {
      await action;
      toast.success(success);
      refreshAccounts();
      done();
    } catch (err) {
      console.error(failure, err);
      toast.error(failure);
    }
  };

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="ghost" size="icon" aria-label={`Actions for ${account.name}`}>
            <MoreHorizontal />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          <DropdownMenuItem onClick={() => setEditOpen(true)}>Edit</DropdownMenuItem>
          {!account.isDefault && (
            <DropdownMenuItem
              onClick={() =>
                change(AccountsService.setDefault(account._id), `${account.name} is now the default`, "Could not change the default account. Try again.", onChanged)
              }
            >
              Set as default
            </DropdownMenuItem>
          )}
          <DropdownMenuItem onClick={() => setDeleteOpen(true)}>Delete</DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>

      <EditAccountDialog
        account={account}
        open={editOpen}
        onClose={() => setEditOpen(false)}
        onSave={async (id, data) => {
          await AccountsService.update(id, data);
          toast.success("Account saved");
          refreshAccounts();
          onChanged();
        }}
      />
      <ConfirmDelete
        open={deleteOpen}
        onOpenChange={setDeleteOpen}
        title={`Delete ${account.name}?`}
        description="All transactions on this account are deleted with it, and your reports and total balance will change. You can't undo this."
        onConfirm={() =>
          change(AccountsService.delete(account._id), `${account.name} deleted`, "Could not delete the account. Try again.", onDeleted)
        }
      />
    </>
  );
}
