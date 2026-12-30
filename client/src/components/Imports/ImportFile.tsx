import { useCallback, useEffect, useRef, useState } from "react";
import { isAxiosError } from "axios";
import { FileText, SlidersHorizontal, Upload, X } from "lucide-react";
import { toast } from "sonner";
import { ColumnSettings } from "@/components/Imports/ColumnSettings";
import { TransactionRowsSkeleton } from "@/components/Transactions/TransactionRow";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Spinner } from "@/components/ui/spinner";
import { useAccounts } from "@/contexts/AccountsContext";
import { useCategories } from "@/contexts/CategoriesContext";
import { useCurrencyFormatter } from "@/hooks/useCurrencyFormatter";
import { parseLocalDate } from "@/lib/date";
import type { ImportMapping, ImportPreview, ImportRecord } from "@/lib/types";
import { cn } from "@/lib/utils";
import { ImportService } from "@/services/imports";

const SHOWN_ERRORS = 5;

const messageOf = (err: unknown, fallback: string): string =>
  (isAxiosError<{ message?: string }>(err) && err.response?.data?.message) || fallback;

/** Pick an account and a file, check what was read from it, then import. */
export function ImportFile({ onImported }: { onImported: (record: ImportRecord) => void }) {
  const { accounts } = useAccounts();
  const { categories } = useCategories();
  const { formatMoney, locale } = useCurrencyFormatter();
  const [pickedAccount, setPickedAccount] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [mapping, setMapping] = useState<ImportMapping>(); // undefined = let the server work it out
  const [preview, setPreview] = useState<ImportPreview | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [showColumns, setShowColumns] = useState(false);
  const [dragging, setDragging] = useState(false);

  const account = accounts.find((a) => a._id === pickedAccount) ?? (accounts.length === 1 ? accounts[0] : undefined);
  const accountId = account?._id;

  const latest = useRef(0);
  useEffect(() => {
    const request = ++latest.current;
    if (!file || !accountId) return;
    setLoading(true);
    setError(null);
    ImportService.preview(accountId, file, mapping)
      .then((data) => request === latest.current && setPreview(data))
      .catch((err) => {
        if (request !== latest.current) return;
        console.error("Error reading file:", err);
        setPreview(null);
        setError(messageOf(err, "The file couldn't be read. Try again."));
      })
      .finally(() => request === latest.current && setLoading(false));
  }, [file, accountId, mapping]);

  const chooseFile = useCallback((next: File | null) => {
    latest.current++; // a preview still on its way belongs to the old file
    setFile(next);
    setMapping(undefined);
    setPreview(null);
    setError(null);
    setLoading(false);
    setShowColumns(false);
  }, []);

  const complete =
    preview && preview.mapping.date !== null &&
    (preview.mapping.amount !== null || preview.mapping.outflow !== null || preview.mapping.inflow !== null);

  const handleImport = async () => {
    if (!file || !accountId || !preview) return;
    setSaving(true);
    try {
      const record = await ImportService.create(accountId, file, preview.mapping);
      toast.success(`${record.importedCount} ${record.importedCount === 1 ? "transaction" : "transactions"} imported`);
      chooseFile(null);
      onImported(record);
    } catch (err) {
      console.error("Error importing:", err);
      toast.error(messageOf(err, "Could not import the file. Try again."));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Card className="space-y-4 p-5">
      <div className="max-w-sm">
        <Label htmlFor="import-account">Account</Label>
        <Select value={accountId ?? ""} onValueChange={setPickedAccount}>
          <SelectTrigger id="import-account"><SelectValue placeholder="Which account is it from?" /></SelectTrigger>
          <SelectContent>
            {accounts.map((a) => <SelectItem key={a._id} value={a._id}>{a.name} ({a.currency})</SelectItem>)}
          </SelectContent>
        </Select>
      </div>

      {file ? (
        <div className="flex items-center gap-3 rounded-lg bg-accent/60 py-1.5 pr-1.5 pl-3 text-sm">
          <FileText aria-hidden className="size-4 shrink-0" />
          <span className="min-w-0 flex-1 truncate font-medium">{file.name}</span>
          <Button variant="ghost" size="icon" aria-label="Remove file" disabled={saving} onClick={() => chooseFile(null)}><X /></Button>
        </div>
      ) : (
        <label
          onDragOver={(e) => {
            e.preventDefault();
            setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDragging(false);
            if (e.dataTransfer.files[0]) chooseFile(e.dataTransfer.files[0]);
          }}
          className={cn(
            "flex cursor-pointer flex-col items-center gap-1 rounded-xl border border-dashed p-8 text-center transition-[background-color,border-color,scale] duration-150 hover:bg-accent/40 active:scale-[0.99] has-focus-visible:ring-2 has-focus-visible:ring-ring",
            dragging && "border-primary bg-accent"
          )}
        >
          <Upload aria-hidden className="mb-2 size-6 text-primary" />
          <span className="font-medium">Drop a bank statement here or choose a file</span>
          <span className="text-sm text-muted-foreground">CSV from any bank, up to 5 MB. You check it before anything is saved.</span>
          <input type="file" accept=".csv,.tsv,.txt,text/csv" className="sr-only" onChange={(e) => e.target.files?.[0] && chooseFile(e.target.files[0])} />
        </label>
      )}

      {file && !accountId && <p role="status" className="text-sm text-muted-foreground">Choose the account to see what's in the file.</p>}
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      {loading && !preview && <TransactionRowsSkeleton rows={4} />}

      {preview && (
        <div aria-busy={loading} className={cn("space-y-4 transition-opacity", loading && "opacity-60")}>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p role="status" className="text-sm">
              {complete ? (
                <>
                  <span className="font-semibold">{preview.newCount} new</span>
                  {preview.categorizedCount > 0 && ` · ${preview.categorizedCount} categorized for you`}
                  {preview.duplicateCount > 0 && ` · ${preview.duplicateCount} already on the account`}
                  {preview.errorCount > 0 && <span className="text-destructive"> · {preview.errorCount} can't be read</span>}
                </>
              ) : (
                "The columns weren't recognized. Choose the date and the amount below."
              )}
            </p>
            {complete && (
              <Button variant="outline" size="sm" aria-expanded={showColumns} onClick={() => setShowColumns(!showColumns)}>
                <SlidersHorizontal /> Columns
              </Button>
            )}
          </div>

          {(showColumns || !complete) && (
            <ColumnSettings
              columns={preview.columns}
              mapping={mapping ?? preview.mapping}
              onChange={(next) => {
                setShowColumns(true); // stays open once the last missing column is chosen
                setMapping(next);
              }}
            />
          )}

          {complete && preview.errors.length > 0 && (
            <ul className="space-y-0.5 text-sm text-muted-foreground">
              {preview.errors.slice(0, SHOWN_ERRORS).map((e) => <li key={e.rowNumber}>Row {e.rowNumber}: {e.message}</li>)}
              {preview.errorCount > SHOWN_ERRORS && <li>and {preview.errorCount - SHOWN_ERRORS} more</li>}
            </ul>
          )}

          {preview.rows.length > 0 && account && (
            <div tabIndex={0} role="region" aria-label="Preview" className="max-h-80 overflow-y-auto rounded-lg border px-4 outline-none focus-visible:ring-2 focus-visible:ring-ring">
              <ul className="divide-y">
                {preview.rows.map((row) => {
                  const category = categories.find((c) => c._id === row.categoryId);
                  return (
                    <li key={row.rowNumber} className={cn("flex items-center gap-3 py-2 text-sm", row.duplicate && "text-muted-foreground")}>
                      <div className="min-w-0 flex-1">
                        <p className="truncate font-medium">{row.description || "No description"}</p>
                        <p className="truncate text-xs text-muted-foreground">
                          {parseLocalDate(row.date).toLocaleDateString(locale, { day: "numeric", month: "short", year: "numeric" })}
                          {row.duplicate && " · Already on the account"}
                          {category && ` · ${category.icon ?? ""} ${category.name}`}
                        </p>
                      </div>
                      <span className={cn("font-semibold whitespace-nowrap tabular-nums", row.type === "income" && !row.duplicate && "text-positive")}>
                        {row.type === "income" ? "+" : "−"}{formatMoney(row.amount, account.currency)}
                      </span>
                    </li>
                  );
                })}
              </ul>
              {preview.newCount + preview.duplicateCount > preview.rows.length && (
                <p className="border-t py-2 text-center text-xs text-muted-foreground">
                  First {preview.rows.length} of {preview.newCount + preview.duplicateCount}
                </p>
              )}
            </div>
          )}

          {complete && (
            <Button className="w-full sm:w-auto" onClick={handleImport} disabled={preview.newCount === 0 || loading || saving}>
              {saving && <Spinner />}
              {preview.newCount === 0 ? "Nothing new to import" : `Import ${preview.newCount} ${preview.newCount === 1 ? "transaction" : "transactions"}`}
            </Button>
          )}
        </div>
      )}
    </Card>
  );
}
