"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { ChevronDown, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { ConfirmDelete } from "@/components/ConfirmDelete";
import { LoadError, type Loadable } from "@/components/Dashboard/DashboardCard";
import { ImportFile } from "@/components/Imports/ImportFile";
import { ImportTransactions } from "@/components/Imports/ImportTransactions";
import { TransactionRowsSkeleton } from "@/components/Transactions/TransactionRow";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { useAccounts } from "@/contexts/AccountsContext";
import { useCurrencyFormatter } from "@/hooks/useCurrencyFormatter";
import type { ImportRecord } from "@/lib/types";
import { cn } from "@/lib/utils";
import { ImportService } from "@/services/imports";

export default function ImportsPage() {
  const { accounts } = useAccounts();
  const { locale } = useCurrencyFormatter();
  const [imports, setImports] = useState<Loadable<ImportRecord[]>>();
  const [openId, setOpenId] = useState<string | null>(null);
  const [deleting, setDeleting] = useState<ImportRecord | null>(null);
  const [deleteOpen, setDeleteOpen] = useState(false);

  const latest = useRef(0);
  const load = useCallback(async () => {
    const request = ++latest.current;
    try {
      const data = await ImportService.getImports();
      if (request === latest.current) setImports(data);
    } catch (err) {
      if (request !== latest.current) return;
      console.error("Error loading imports:", err);
      setImports((previous) => previous ?? null);
      toast.error("Past imports couldn't be refreshed.", { id: "imports-load" });
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const handleDelete = async () => {
    if (!deleting) return;
    try {
      await ImportService.deleteImport(deleting._id);
      toast.success("Import deleted");
      load();
    } catch (err) {
      console.error("Error deleting import:", err);
      toast.error("Could not delete the import. Try again.");
    }
  };

  return (
    <div className="mx-auto w-full max-w-4xl space-y-4 md:px-6 md:pb-6">
      <h1 className="text-2xl font-semibold tracking-tight">Import transactions</h1>

      <ImportFile
        onImported={(record) => {
          setOpenId(record._id); // straight on to picking categories
          load();
        }}
      />

      <section aria-busy={imports === undefined}>
        <h2 className="mb-2 font-semibold">Past imports</h2>
        <Card className="px-5 py-1">
          {imports === undefined ? (
            <TransactionRowsSkeleton rows={3} />
          ) : imports === null ? (
            <div className="py-5"><LoadError onRetry={load} /></div>
          ) : imports.length === 0 ? (
            <p className="py-6 text-center text-sm text-muted-foreground">Nothing imported yet</p>
          ) : (
            <ul className="divide-y">
              {imports.map((record) => {
                const account = accounts.find((a) => a._id === record.accountId);
                const open = openId === record._id;
                return (
                  <li key={record._id} className="py-1.5">
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        aria-expanded={open}
                        onClick={() => setOpenId(open ? null : record._id)}
                        className="-ml-2 flex min-w-0 flex-1 items-center gap-3 rounded-lg p-2 text-left text-sm transition-colors outline-none hover:bg-accent/60 focus-visible:ring-2 focus-visible:ring-ring"
                      >
                        <ChevronDown aria-hidden className={cn("size-4 shrink-0 transition-transform duration-200", !open && "-rotate-90")} />
                        <span className="min-w-0">
                          <span className="block truncate font-medium">{record.fileName}</span>
                          <span className="block text-xs text-muted-foreground">
                            {[
                              new Date(record.uploadDate).toLocaleDateString(locale, { day: "numeric", month: "short", year: "numeric" }),
                              account?.name,
                              `${record.importedCount} imported`,
                              (record.duplicateCount ?? 0) > 0 && `${record.duplicateCount} already there`,
                              record.skippedCount > 0 && `${record.skippedCount} unreadable`,
                            ].filter(Boolean).join(" · ")}
                          </span>
                        </span>
                      </button>
                      <Button
                        variant="ghost"
                        size="icon"
                        aria-label={`Delete ${record.fileName}`}
                        onClick={() => {
                          setDeleting(record);
                          setDeleteOpen(true);
                        }}
                      >
                        <Trash2 />
                      </Button>
                    </div>
                    {open && <div className="border-t sm:pl-7"><ImportTransactions importId={record._id} currency={account?.currency} /></div>}
                  </li>
                );
              })}
            </ul>
          )}
        </Card>
      </section>

      <ConfirmDelete
        open={deleteOpen}
        onOpenChange={setDeleteOpen}
        title={`Delete ${deleting?.fileName}?`}
        description="The transactions it added are deleted too, and your balance changes back."
        onConfirm={handleDelete}
      />
    </div>
  );
}
