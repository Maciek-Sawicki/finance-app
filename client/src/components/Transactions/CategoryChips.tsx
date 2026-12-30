import { useState } from "react";
import type { Category } from "@/lib/types";
import { cn } from "@/lib/utils";

const SHOWN = 8;
const CHIP =
  "h-9 rounded-full border px-3 text-sm transition-[color,background-color,scale] duration-150 outline-none focus-visible:ring-2 focus-visible:ring-ring active:scale-95";

type CategoryChipsProps = {
  /** Most likely first; the rest hide behind "More". */
  categories: Category[];
  value: string;
  onChange: (categoryId: string) => void;
};

export function CategoryChips({ categories, value, onChange }: CategoryChipsProps) {
  const [expanded, setExpanded] = useState(false);
  const shown = expanded ? categories : categories.filter((c, i) => i < SHOWN || c._id === value);

  return (
    <div role="group" aria-label="Category" className="flex flex-wrap gap-2">
      {shown.map((c) => (
        <button
          key={c._id}
          type="button"
          aria-pressed={c._id === value}
          onClick={() => onChange(c._id)}
          className={cn(CHIP, "max-w-full truncate", c._id === value ? "border-primary bg-primary text-primary-foreground" : "hover:bg-accent")}
        >
          {c.icon} {c.name}
        </button>
      ))}
      {!expanded && categories.length > shown.length && (
        <button type="button" onClick={() => setExpanded(true)} className={cn(CHIP, "border-dashed text-muted-foreground hover:bg-accent")}>
          More ({categories.length - shown.length})
        </button>
      )}
      {categories.length === 0 && <p className="text-sm text-muted-foreground">No categories of this type yet</p>}
    </div>
  );
}
