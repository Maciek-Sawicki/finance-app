const decimalMark = (locale: string) =>
  new Intl.NumberFormat(locale).formatToParts(1.5).find((part) => part.type === "decimal")?.value;

/**
 * An amount as people type it: "12,50", "12.50", "1 234,56", "1,234.56". Comma
 * and dot both work in every region; NaN when it isn't a number.
 */
export const parseAmount = (text: string, locale: string): number => {
  const compact = text.replace(/[\s'’]/g, "").replace(/\u2212/g, "-"); // \s includes non-breaking spaces
  const [, sign, digits] = /^(-?)([\d.,]*\d[\d.,]*)$/.exec(compact) ?? [];
  if (digits === undefined) return NaN;

  const separators = digits.match(/[.,]/g) ?? [];
  const last = separators.at(-1);
  const repeated = separators.length > 1 && separators.every((s) => s === last);
  // "1,234" is a thousand and something, unless the region writes decimals that way.
  const thousands = /^[1-9]\d{0,2}[.,]\d{3}$/.test(digits) && last !== decimalMark(locale);
  const cut = last && !repeated && !thousands ? digits.lastIndexOf(last) : digits.length;

  const whole = digits.slice(0, cut);
  if (!/^(\d*|\d{1,3}(\.\d{3})+|\d{1,3}(,\d{3})+)$/.test(whole)) return NaN;
  return Number(`${sign}${whole.replace(/[.,]/g, "") || 0}.${digits.slice(cut + 1) || 0}`);
};

/** The way the region writes an amount, without the currency, for an input. */
export const formatAmountInput = (value: number, locale: string, currency: string): string =>
  new Intl.NumberFormat(locale, { style: "currency", currency })
    .formatToParts(value)
    .filter((part) => part.type !== "currency" && !(part.type === "literal" && !part.value.trim()))
    .map((part) => part.value)
    .join("")
    .replace(/[\u200e\u200f\u061c]/g, ""); // invisible direction marks in Arabic
