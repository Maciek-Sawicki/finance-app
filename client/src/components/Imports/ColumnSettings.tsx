import { SegmentedControl } from "@/components/SegmentedControl";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import type { ImportMapping, ImportPreview } from "@/lib/types";

const AMOUNT_MODES = [
  { value: "single", label: "One column" },
  { value: "split", label: "Out and in" },
] as const;

const DATE_ORDERS = [
  { value: "dmy", label: "Day first" },
  { value: "mdy", label: "Month first" },
] as const;

type ColumnSettingsProps = {
  columns: ImportPreview["columns"];
  mapping: ImportMapping;
  onChange: (mapping: ImportMapping) => void;
};

export function ColumnSettings({ columns, mapping, onChange }: ColumnSettingsProps) {
  const set = (change: Partial<ImportMapping>) => onChange({ ...mapping, ...change });
  const split = mapping.outflow !== null || mapping.inflow !== null;

  const columnSelect = (field: "date" | "amount" | "outflow" | "inflow", label: string) => (
    <div className="min-w-0">
      <Label htmlFor={`import-${field}`}>{label}</Label>
      <Select value={mapping[field] === null ? "" : String(mapping[field])} onValueChange={(value) => set({ [field]: Number(value) })}>
        <SelectTrigger id={`import-${field}`}><SelectValue placeholder="Choose column" /></SelectTrigger>
        <SelectContent>
          {columns.map(({ name, sample }, i) => (
            <SelectItem key={i} value={String(i)}>{sample ? `${name} (${sample.slice(0, 30)})` : name}</SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );

  return (
    <div className="@container space-y-4 rounded-lg border p-4">
      <div className="grid gap-4 @lg:grid-cols-2">
        <div className="space-y-2">
          {columnSelect("date", "Date")}
          <SegmentedControl label="Date order" options={DATE_ORDERS} value={mapping.dateOrder} onChange={(dateOrder) => set({ dateOrder })} />
        </div>
        <div className="space-y-2">
          {split ? (
            <div className="grid grid-cols-2 gap-3">
              {columnSelect("outflow", "Money out")}
              {columnSelect("inflow", "Money in")}
            </div>
          ) : (
            columnSelect("amount", "Amount")
          )}
          <SegmentedControl
            label="Amount layout"
            options={AMOUNT_MODES}
            value={split ? "split" : "single"}
            onChange={(mode) => {
              if (mode === (split ? "split" : "single")) return;
              const column = mapping.amount ?? mapping.outflow ?? mapping.inflow ?? 0;
              set(mode === "split" ? { amount: null, outflow: column, inflow: null } : { amount: column, outflow: null, inflow: null });
            }}
          />
          {!split && (
            <div className="flex items-start gap-2">
              <Checkbox id="import-invert" className="mt-0.5" checked={mapping.invert} onCheckedChange={(checked) => set({ invert: checked === true })} />
              <Label htmlFor="import-invert" className="leading-normal">Positive amounts are expenses</Label>
            </div>
          )}
        </div>
      </div>

      <div role="group" aria-label="Description columns">
        <p className="mb-2 text-sm font-medium">Description</p>
        <div className="flex flex-wrap gap-x-4 gap-y-2">
          {columns.map(({ name }, i) => (
            <div key={i} className="flex min-w-0 items-center gap-2">
              <Checkbox
                id={`import-description-${i}`}
                checked={mapping.description.includes(i)}
                onCheckedChange={(checked) =>
                  set({ description: checked === true ? [...mapping.description, i].sort((a, b) => a - b) : mapping.description.filter((c) => c !== i) })
                }
              />
              <Label htmlFor={`import-description-${i}`} className="truncate font-normal">{name}</Label>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
