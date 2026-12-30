import { lazy, Suspense, useEffect, useState } from "react";
import { Plus } from "lucide-react";
import { useMatch } from "react-router-dom";
import { Button } from "@/components/ui/button";

// Loads right away, but the page doesn't wait for it.
const TransactionDialog = lazy(() =>
  import("@/components/Transactions/TransactionDialog").then((module) => ({ default: module.TransactionDialog }))
);

/** On every page: in the top bar, or in the thumb's reach on phones. The N key opens it too. */
export function AddTransactionButton({ onChanged }: { onChanged: () => void }) {
  const [open, setOpen] = useState(false);
  const accountPage = useMatch("/accounts/:id");

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key.toLowerCase() !== "n" || e.ctrlKey || e.metaKey || e.altKey || e.repeat) return;
      const target = e.target as HTMLElement;
      const busy = document.querySelector('[role="dialog"], [role="alertdialog"], [role="menu"], [role="listbox"]');
      if (busy || target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName)) return;
      e.preventDefault(); // or the letter lands in the amount
      setOpen(true);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  return (
    <>
      <Button
        aria-label="Add transaction"
        aria-keyshortcuts="n"
        title="Add transaction (N)"
        onClick={() => setOpen(true)}
        className="ml-auto max-sm:fixed max-sm:right-4 max-sm:bottom-4 max-sm:z-40 max-sm:size-14 max-sm:rounded-full max-sm:shadow-lg"
      >
        <Plus className="max-sm:size-6" />
        <span className="max-sm:hidden">Add transaction</span>
      </Button>
      <Suspense fallback={null}>
        <TransactionDialog open={open} onClose={() => setOpen(false)} onChanged={onChanged} pageAccountId={accountPage?.params.id} />
      </Suspense>
    </>
  );
}
