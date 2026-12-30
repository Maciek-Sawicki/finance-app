"use client";

import { formatAmountInput, parseAmount } from "@/lib/amount";
import { useUserSettings } from "@/contexts/UserSettingsContext";

export function useCurrencyFormatter() {
  const { settings } = useUserSettings();

  const locale = settings?.locale ?? "en-US";

  const formatNumber = (value: number) =>
    new Intl.NumberFormat(locale, {
      style: "decimal",
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }).format(value);

  // With the currency's own number of decimals (JPY 0, KWD 3).
  const formatMoney = (value: number, currency: string) =>
    new Intl.NumberFormat(locale, { style: "currency", currency }).format(value);

  return {
    formatNumber,
    formatMoney,
    locale,
    /** Reads what was typed into an AmountInput; NaN when it isn't a number. */
    parseAmount: (text: string) => parseAmount(text, locale),
    /** A stored amount as the text to start an AmountInput with. */
    toAmountText: (value: number, currency: string) => formatAmountInput(value, locale, currency),
  };
}
