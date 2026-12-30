import { createSuggester } from '../services/categorySuggester.js';

const spent = (description: string, categoryId: string, type = 'expense') => ({ description, categoryId, type });

// Newest first, like the repository returns it.
const suggest = createSuggester([
  spent('ZAKUP BLIK ŻABKA Z1234 ŁÓDŹ', 'food'),
  spent('ZAKUP BLIK ŻABKA Z1234 ŁÓDŹ', 'food'),
  spent('ZAKUP BLIK ŻABKA Z9 KRAKÓW', 'food'),
  spent('ZAKUP BLIK ORLEN 55', 'transport'),
  spent('ZAKUP BLIK ORLEN 56', 'transport'),
  ...['home', 'home', 'home', 'gifts', 'gifts', 'gifts', 'gifts', 'gifts', 'gifts'].map((c) => spent('Allegro', c)),
  spent('Allegro', 'refunds', 'income'),
  ...['a', 'a', 'b', 'b', 'c'].map((c) => spent('Amazon', c)),
]);

describe('createSuggester', () => {
  it.each([
    ['the same description, ignoring numbers and case', 'zakup blik orlen 99', 'transport'],
    ['what the latest payments use, not the most over all time', 'ALLEGRO', 'home'],
    ['the merchant, past words shared by many categories', 'ZAKUP BLIK ŻABKA Z77 GDYNIA', 'food'],
    ['nothing for a new merchant in a known city', 'ZAKUP BLIK KINO ŁÓDŹ', null],
    ['nothing for a merchant seen too rarely', 'ORLEN GDYNIA', null],
    ['nothing when the latest payments disagree', 'Amazon', null],
    ['nothing without words', '1234 / 55', null],
  ])('suggests %s', (_name, description, expected) => {
    expect(suggest({ type: 'expense', description })).toBe(expected);
  });

  it("doesn't take bank filler for a merchant, even when nearly all of it is one category", () => {
    const mostlyFood = createSuggester(Array.from({ length: 10 }, (_, i) => spent(`ZAKUP BLIK ŻABKA ${i}`, 'food')));
    expect(mostlyFood({ type: 'expense', description: 'ZAKUP BLIK SZEWC' })).toBeNull();
    expect(mostlyFood({ type: 'expense', description: 'PŁATNOŚĆ KARTĄ ŻABKA GDAŃSK' })).toBe('food');
  });

  it('keeps income and expenses apart', () => {
    expect(suggest({ type: 'income', description: 'Allegro' })).toBe('refunds');
    expect(suggest({ type: 'income', description: 'ŻABKA' })).toBeNull();
  });
});
