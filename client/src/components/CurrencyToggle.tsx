import { cn } from "@/lib/utils";

type CurrencyToggleProps = { currency: string; currencies: string[]; onChange: (currency: string) => void };

export function CurrencyToggle({ currency, currencies, onChange }: CurrencyToggleProps) {
  if (currencies.length < 2) return null;
  return (
    <div role="group" aria-label="Currency" className="flex w-fit gap-0.5 rounded-lg bg-secondary/80 p-1">
      {currencies.map((code) => (
        <button
          key={code}
          type="button"
          aria-pressed={code === currency}
          onClick={() => onChange(code)}
          className={cn(
            "h-8 min-w-12 rounded-md px-3 text-sm font-medium transition-[color,background-color,scale] duration-150 outline-none focus-visible:ring-2 focus-visible:ring-ring active:scale-95",
            code === currency ? "bg-foreground text-background" : "text-foreground hover:bg-foreground/10"
          )}
        >
          {code}
        </button>
      ))}
    </div>
  );
}
