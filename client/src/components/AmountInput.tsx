import * as React from "react";
import { Input } from "@/components/ui/input";
import { useCurrencyFormatter } from "@/hooks/useCurrencyFormatter";

type AmountInputProps = Omit<React.ComponentProps<"input">, "value" | "onChange" | "type"> & {
  /** The text as typed; read it with `parseAmount` from useCurrencyFormatter. */
  value: string;
  onChange: (value: string) => void;
  currency?: string;
  /** Without the input's own look, for a large amount. */
  plain?: boolean;
};

/**
 * Takes a comma or a dot, whatever the region. On leaving the field the amount
 * is rewritten the region's way, which shows how it was understood.
 */
export const AmountInput = React.forwardRef<HTMLInputElement, AmountInputProps>(
  ({ value, onChange, currency = "USD", plain = false, onBlur, ...props }, ref) => {
    const { parseAmount, toAmountText } = useCurrencyFormatter();
    const Field = plain ? "input" : Input;
    return (
      <Field
        ref={ref}
        type="text"
        inputMode="decimal"
        autoComplete="off"
        placeholder={toAmountText(0, currency)}
        {...props}
        value={value}
        onChange={(e: React.ChangeEvent<HTMLInputElement>) => onChange(e.target.value)}
        onBlur={(e: React.FocusEvent<HTMLInputElement>) => {
          const amount = parseAmount(value);
          if (!Number.isNaN(amount)) onChange(toAmountText(amount, currency));
          onBlur?.(e);
        }}
      />
    );
  }
);
AmountInput.displayName = "AmountInput";
