// Run with `npm test` (Node 22.18+ reads the TypeScript import directly).
import assert from "node:assert/strict";
import { test } from "node:test";
import { formatAmountInput, parseAmount } from "../src/lib/amount.ts";

test("comma and dot are both decimals in every region", () => {
  const cases = [
    ["12,50", 12.5], ["12.50", 12.5], ["12,", 12], [",5", 0.5], ["0,125", 0.125], ["-7,20", -7.2],
    ["1 234,56", 1234.56], ["1.234,56", 1234.56], ["1,234.56", 1234.56], ["1'234.50", 1234.5], ["1.234.567", 1234567],
  ];
  for (const locale of ["pl-PL", "en-US", "de-DE"])
    for (const [text, value] of cases) assert.equal(parseAmount(text, locale), value, `${locale} ${text}`);
});

test("three digits after a lone separator are thousands, unless the region uses it for decimals", () => {
  assert.equal(parseAmount("1,234", "en-US"), 1234);
  assert.equal(parseAmount("1.234", "pl-PL"), 1234);
  assert.equal(parseAmount("1,234", "pl-PL"), 1.234);
});

test("anything else is rejected", () => {
  for (const text of ["", "abc", "1e3", "12,34,56", "1.2.3,4", "--5", "12zł", ".", ","])
    assert.equal(parseAmount(text, "pl-PL"), NaN, text);
});

test("what an input shows reads back as the same amount in every supported region", () => {
  const locales = "en-US de-DE fr-FR es-ES it-IT nl-NL en-GB pl-PL de-CH ja-JP en-CA en-AU en-NZ sv-SE nb-NO da-DK cs-CZ hu-HU ar-AE";
  const amounts = { PLN: [0, 0.5, 12.5, 1234.56, 1234567.89, -1500], JPY: [5, 1234], KWD: [1.234, 1234.5] };
  for (const locale of locales.split(" "))
    for (const [currency, values] of Object.entries(amounts))
      for (const value of values)
        assert.equal(parseAmount(formatAmountInput(value, locale, currency), locale), value, `${locale} ${currency} ${value}`);
});
