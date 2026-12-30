import { cn } from "@/lib/utils";

type SegmentedControlProps<T extends string> = {
  label: string;
  options: readonly { value: T; label: string }[];
  value: T;
  onChange: (value: T) => void;
};

export function SegmentedControl<T extends string>({ label, options, value, onChange }: SegmentedControlProps<T>) {
  return (
    <div role="group" aria-label={label} className="flex w-fit max-w-full gap-0.5 rounded-lg bg-secondary/80 p-1 overflow-x-auto">
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          aria-pressed={option.value === value}
          onClick={() => onChange(option.value)}
          className={cn(
            "h-8 min-w-12 shrink-0 rounded-md px-3 text-sm font-medium whitespace-nowrap transition-[color,background-color,scale] duration-150 outline-none focus-visible:ring-2 focus-visible:ring-ring active:scale-95",
            option.value === value ? "bg-foreground text-background" : "text-foreground hover:bg-foreground/10"
          )}
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}
