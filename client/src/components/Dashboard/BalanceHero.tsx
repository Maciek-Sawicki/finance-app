import { CurrencyToggle } from "@/components/CurrencyToggle";
import { MoneyFlow } from "@/components/MoneyFlow";
import { Skeleton } from "@/components/ui/skeleton";
import { localDateString } from "@/lib/date";
import type { MonthlySummaryData, TotalBalanceResponse } from "@/lib/types";
import { LoadError, type Loadable } from "./DashboardCard";

type BalanceHeroProps = {
  balance: Loadable<TotalBalanceResponse>;
  summary: Loadable<MonthlySummaryData>;
  currency: string;
  currencies: string[];
  onCurrencyChange: (currency: string) => void;
  onRetry: () => void;
};

export function BalanceHero({ balance, summary, currency, currencies, onCurrencyChange, onRetry }: BalanceHeroProps) {
  const month = summary?.monthlySummary[localDateString().slice(0, 7)];

  return (
    // Always dark: the gradient's plain ground carries the text in both themes.
    <section
      aria-label="Total balance"
      className="dark relative isolate flex min-h-60 flex-col justify-between gap-6 overflow-hidden rounded-xl border bg-background p-6 text-foreground"
    >
      <div aria-hidden className="absolute inset-0 -z-10 bg-brand-gradient @max-3xl:-right-3/5 @max-3xl:-bottom-3/5" />

      {balance === null ? (
        <LoadError onRetry={onRetry} />
      ) : (
        <>
          <div>
            <p className="text-sm text-foreground/85">Total balance</p>
            {balance ? (
              <>
                <p className="text-4xl font-semibold tracking-tight tabular-nums sm:text-5xl">
                  <MoneyFlow value={balance.totalBalance} currency={balance.currency} />
                </p>
                <p className="text-sm text-foreground/85 tabular-nums">
                  <MoneyFlow value={balance.totalAfterRP} currency={balance.currency} /> after pending
                </p>
              </>
            ) : (
              <>
                <Skeleton className="my-[9px] h-10 w-72 max-w-full sm:my-[17px]" />
                <Skeleton className="my-0.5 h-4 w-44" />
              </>
            )}
          </div>

          <div className="flex flex-wrap items-end gap-x-8 gap-y-4">
            {([["Income this month", month?.totalIncome], ["Expenses this month", month?.totalExpense]] as const).map(([label, value]) => (
              <div key={label}>
                <p className="text-sm text-foreground/85">{label}</p>
                {summary ? (
                  <p className="text-lg font-semibold tabular-nums"><MoneyFlow value={value ?? 0} currency={summary.targetCurrency} /></p>
                ) : summary === null ? (
                  <p className="text-lg">—</p>
                ) : (
                  <Skeleton className="mt-1 h-6 w-28" />
                )}
              </div>
            ))}
          </div>

          <CurrencyToggle currency={currency} currencies={currencies} onChange={onCurrencyChange} />
        </>
      )}
    </section>
  );
}
