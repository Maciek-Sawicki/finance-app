import { SegmentedControl } from "@/components/SegmentedControl";

type CurrencyToggleProps = { currency: string; currencies: string[]; onChange: (currency: string) => void };

export function CurrencyToggle({ currency, currencies, onChange }: CurrencyToggleProps) {
  if (currencies.length < 2) return null;
  return (
    <SegmentedControl
      label="Currency"
      options={currencies.map((code) => ({ value: code, label: code }))}
      value={currency}
      onChange={onChange}
    />
  );
}
