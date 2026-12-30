import NumberFlow from "@number-flow/react";
import { useCurrencyFormatter } from "@/hooks/useCurrencyFormatter";

/** An amount that rolls to its new value when it changes. */
export function MoneyFlow({ value, currency }: { value: number; currency: string }) {
  const { locale } = useCurrencyFormatter();
  return <NumberFlow value={value} locales={locale} format={{ style: "currency", currency }} />;
}
