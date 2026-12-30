// Guesses the category of an imported transaction from how the user has
// categorized similar ones. Kept free of I/O so it's testable without a database.

interface Categorized {
  type: string;
  description: string;
  categoryId: string;
}

// Letters only: dates, card and reference numbers differ on every payment.
export const wordsOf = (description: string): string[] => description.toLowerCase().match(/\p{L}{3,}/gu) ?? [];

// What banks write around the merchant. If most of someone's card payments are
// food, "purchase" alone would otherwise mean food.
const FILLER = new Set(
  ("zakup zakupy płatność płatności platnosc kartą karta karty karcie blik przelew przelewy przychodzący wychodzący transakcja " +
    "transakcji przy użyciu terminal internet tytuł payment purchase card debit credit contactless transfer transaction online " +
    "visa mastercard pos the for from").split(" ")
);

const LATEST = 5; // so a changed habit wins over years of the old one
const MIN_SEEN = 3;
const MIN_SHARE = 0.8;

const mostCommon = (categoryIds: string[]): { categoryId: string; share: number } => {
  const counts = new Map<string, number>();
  for (const id of categoryIds) counts.set(id, (counts.get(id) ?? 0) + 1);
  const [categoryId, count] = [...counts].reduce((best, entry) => (entry[1] > best[1] ? entry : best));
  return { categoryId, share: count / categoryIds.length };
};

// `history` has to be sorted newest first.
//
// The same description wins: the category most of its latest payments have.
// Otherwise the first telling word decides, usually the merchant: words used
// across categories and bank filler ("purchase", "blik") are skipped, and a word that is new
// or rare means no guess, so "KINO ŁÓDŹ" doesn't follow "ŻABKA ŁÓDŹ".
// shortcut: filler is only listed in Polish and English, extend FILLER for banks in other languages.
export const createSuggester = (history: Categorized[]) => {
  const byDescription = new Map<string, string[]>();
  const byWord = new Map<string, string[]>();
  const add = (map: Map<string, string[]>, key: string, categoryId: string) => {
    const list = map.get(key);
    if (list) list.push(categoryId);
    else map.set(key, [categoryId]);
  };
  for (const { type, description, categoryId } of history) {
    const words = wordsOf(description);
    if (words.length === 0) continue;
    add(byDescription, `${type}|${words.join(" ")}`, categoryId);
    for (const word of new Set(words)) add(byWord, `${type}|${word}`, categoryId);
  }

  return ({ type, description }: { type: string; description: string }): string | null => {
    const words = wordsOf(description);
    const same = byDescription.get(`${type}|${words.join(" ")}`);
    if (same) {
      const { categoryId, share } = mostCommon(same.slice(0, LATEST));
      return share > 0.5 ? categoryId : null;
    }
    for (const word of words) {
      if (FILLER.has(word)) continue;
      const seen = byWord.get(`${type}|${word}`);
      if (!seen) return null;
      const { categoryId, share } = mostCommon(seen);
      if (share >= MIN_SHARE) return seen.length >= MIN_SEEN ? categoryId : null;
    }
    return null;
  };
};
