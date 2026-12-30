import { Link } from "react-router-dom";
import { MoneyFlow } from "@/components/MoneyFlow";
import { Card } from "@/components/ui/card";
import { ProgressBar } from "@/components/ui/progress";
import { Skeleton } from "@/components/ui/skeleton";
import { useCurrencyFormatter } from "@/hooks/useCurrencyFormatter";
import type { Account } from "@/lib/types";

type AccountCardProps = {
  account: Account;
  /** Percent of all money held (accounts above zero); null for an account at or below zero. */
  share: number | null;
};

export function AccountCard({ account, share }: AccountCardProps) {
  const { formatMoney, locale } = useCurrencyFormatter();
  const { balance, balanceAfterRP, currency, convertedBalance, convertedCurrency } = account;

  return (
    <Link
      to={`/accounts/${account._id}`}
      className="block h-full rounded-xl outline-none transition-[scale] duration-150 focus-visible:ring-2 focus-visible:ring-ring active:scale-[0.99] motion-reduce:active:scale-100"
    >
      <Card className="flex h-full min-h-52 flex-col p-5 transition-colors hover:border-primary/50">
        <div className="flex items-center gap-3">
          <span aria-hidden className="grid size-10 shrink-0 place-items-center rounded-lg bg-accent text-lg">
            {account.icon || "🏦"}
          </span>
          <div className="min-w-0 flex-1">
            <h2 className="truncate font-semibold">{account.name}</h2>
            <p className="truncate text-sm text-muted-foreground">
              <span className="capitalize">{account.type}</span>
              {account.description && ` · ${account.description}`}
            </p>
          </div>
          {account.isDefault && (
            <span className="rounded-full bg-accent px-2.5 py-0.5 text-xs font-medium">Default</span>
          )}
        </div>

        <div className="mt-4 tabular-nums">
          <p className="text-2xl font-semibold tracking-tight">{formatMoney(balance, currency)}</p>
          {convertedBalance !== undefined && convertedCurrency && convertedCurrency !== currency && (
            <p className="text-sm text-muted-foreground">
              ≈ <MoneyFlow value={convertedBalance} currency={convertedCurrency} />
            </p>
          )}
          {balanceAfterRP !== balance && (
            <p className="text-sm text-muted-foreground">{formatMoney(balanceAfterRP, currency)} after pending</p>
          )}
        </div>

        {share !== null && (
          <div className="mt-auto pt-4">
            <p className="mb-1.5 text-xs text-muted-foreground">
              {(share / 100).toLocaleString(locale, { style: "percent", maximumFractionDigits: 1 })} of your money
            </p>
            <ProgressBar value={share} color="primary" />
          </div>
        )}
      </Card>
    </Link>
  );
}

export function AccountCardSkeleton() {
  return (
    <Card className="flex min-h-52 flex-col p-5">
      <div className="flex items-center gap-3">
        <Skeleton className="size-10 rounded-lg" />
        <div className="flex-1 space-y-2">
          <Skeleton className="h-4 w-1/2" />
          <Skeleton className="h-3 w-1/3" />
        </div>
      </div>
      <Skeleton className="mt-5 h-7 w-40" />
      <Skeleton className="mt-auto h-3 w-full" />
    </Card>
  );
}
