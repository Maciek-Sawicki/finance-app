export interface CountryConfigEntry {
  name: string;
  locale: string;
  currency: string; // a new user's main currency
}

export const countryConfig: Record<string, CountryConfigEntry> = {
  US: { name: "United States", locale: "en-US", currency: "USD" },
  DE: { name: "Germany", locale: "de-DE", currency: "EUR" },
  FR: { name: "France", locale: "fr-FR", currency: "EUR" },
  ES: { name: "Spain", locale: "es-ES", currency: "EUR" },
  IT: { name: "Italy", locale: "it-IT", currency: "EUR" },
  NL: { name: "Netherlands", locale: "nl-NL", currency: "EUR" },
  GB: { name: "United Kingdom", locale: "en-GB", currency: "GBP" },
  PL: { name: "Poland", locale: "pl-PL", currency: "PLN" },
  CH: { name: "Switzerland", locale: "de-CH", currency: "CHF" },
  JP: { name: "Japan", locale: "ja-JP", currency: "JPY" },
  CA: { name: "Canada", locale: "en-CA", currency: "CAD" },
  AU: { name: "Australia", locale: "en-AU", currency: "AUD" },
  NZ: { name: "New Zealand", locale: "en-NZ", currency: "NZD" },
  SE: { name: "Sweden", locale: "sv-SE", currency: "SEK" },
  NO: { name: "Norway", locale: "nb-NO", currency: "NOK" },
  DK: { name: "Denmark", locale: "da-DK", currency: "DKK" },
  CZ: { name: "Czech Republic", locale: "cs-CZ", currency: "CZK" },
  HU: { name: "Hungary", locale: "hu-HU", currency: "HUF" },
  AE: { name: "United Arab Emirates", locale: "ar-AE", currency: "AED" },
};
