import { CurrencyToggle } from "@/components/CurrencyToggle";
import { LoadError, type Loadable } from "@/components/Dashboard/DashboardCard";
import { MoneyFlow } from "@/components/MoneyFlow";
import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { useCurrencyFormatter } from "@/hooks/useCurrencyFormatter";
import { sumMoney } from "@/lib/money";
import type { Account } from "@/lib/types";

type AccountsSummaryProps = {
  accounts: Loadable<Account[]>;
  currency: string;
  currencies: string[];
  onCurrencyChange: (currency: string) => void;
  onRetry: () => void;
};

export function AccountsSummary({ accounts, currency, currencies, onCurrencyChange, onRetry }: AccountsSummaryProps) {
  const { formatMoney } = useCurrencyFormatter();
  const held = [...new Set(accounts?.map((a) => a.currency))];

  return (
    <Card className="flex min-h-[146px] flex-wrap items-start justify-between gap-4 p-6" aria-busy={accounts === undefined}>
      {accounts === null ? (
        <LoadError onRetry={onRetry} />
      ) : (
        <>
          <div className="min-w-0">
            <p className="text-sm text-muted-foreground">Total balance</p>
            {accounts ? (
              <p className="text-3xl font-semibold tracking-tight tabular-nums sm:text-4xl">
                <MoneyFlow
                  value={sumMoney(accounts.map((a) => a.convertedBalance ?? 0))}
                  currency={accounts[0]?.convertedCurrency ?? currency}
                />
              </p>
            ) : (
              <Skeleton className="my-[9px] h-10 w-64 max-w-full" />
            )}
            {/* Only worth a line when the money sits in more than one currency. */}
            {accounts && held.length > 1 && (
              <p className="text-sm text-muted-foreground tabular-nums">
                {held
                  .map((code) => formatMoney(sumMoney(accounts.filter((a) => a.currency === code).map((a) => a.balance)), code))
                  .join(" + ")}
              </p>
            )}
          </div>
          <CurrencyToggle currency={currency} currencies={currencies} onChange={onCurrencyChange} />
        </>
      )}
    </Card>
  );
}
