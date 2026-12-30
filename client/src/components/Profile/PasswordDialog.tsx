import { useEffect, useState } from "react";
import { isAxiosError } from "axios";
import { toast } from "sonner";
import { PasswordField } from "@/components/PasswordField";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Spinner } from "@/components/ui/spinner";
import { useAuth } from "@/contexts/AuthContext";

const MIN_LENGTH = 8;

export function PasswordDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { user, changePassword } = useAuth();
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [wrong, setWrong] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setCurrent("");
    setNext("");
    setWrong(false);
  }, [open]);

  const valid = current && next.length >= MIN_LENGTH;

  const save = async () => {
    if (!valid || saving) return;
    setSaving(true);
    try {
      await changePassword(current, next);
    } catch (err) {
      const status = isAxiosError(err) ? err.response?.status : undefined;
      if (status === 400) setWrong(true); // the only 400 left once the form is valid
      else toast.error(status === 429 ? "Too many attempts. Try again in 15 minutes." : "Could not change the password. Try again.");
      return;
    } finally {
      setSaving(false);
    }
    toast.success("Password changed");
    onClose();
  };

  return (
    <Dialog open={open} onOpenChange={(isOpen) => !isOpen && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Change password</DialogTitle>
          <DialogDescription>You'll be signed out on your other devices.</DialogDescription>
        </DialogHeader>
        <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); save(); }}>
          {/* So a password manager updates the right entry. */}
          <input type="text" autoComplete="username" value={user?.email ?? ""} readOnly hidden />
          <PasswordField
            id="current-password"
            label="Current password"
            autoComplete="current-password"
            value={current}
            onChange={(value) => { setCurrent(value); setWrong(false); }}
            error={wrong ? "This isn't your current password." : undefined}
          />
          <PasswordField
            id="new-password"
            label="New password"
            autoComplete="new-password"
            value={next}
            onChange={setNext}
            hint={`At least ${MIN_LENGTH} characters.`}
          />
          <DialogFooter className="gap-2 sm:space-x-0">
            <Button type="button" variant="outline" onClick={onClose}>Cancel</Button>
            <Button type="submit" disabled={!valid || saving}>
              {saving && <Spinner />}
              Change password
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
