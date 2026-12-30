"use client";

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

  return { formatNumber, formatMoney, locale };
}
