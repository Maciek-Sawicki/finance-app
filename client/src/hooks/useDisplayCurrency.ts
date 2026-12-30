import { useState } from "react";
import { useUserSettings } from "@/contexts/UserSettingsContext";

/** The currency a page converts its amounts to: the user's default until they pick another. */
export function useDisplayCurrency() {
  const { settings, loading } = useUserSettings();
  const [picked, setPicked] = useState<string | null>(null);
  const defaultCurrency = settings?.defaultCurrency ?? "USD";

  return {
    currency: picked ?? defaultCurrency,
    currencies: [...new Set([defaultCurrency, ...(settings?.favoriteCurrencies ?? [])])],
    setCurrency: setPicked,
    loading,
  };
}
