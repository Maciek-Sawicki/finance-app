import { fromCents, roundMoney, sumMoney, toCents } from '../libs/utils/money.js';

describe('money', () => {
  it('rounds decimal halves up, where toFixed gets them wrong', () => {
    expect((1.005).toFixed(2)).toBe('1.00'); // the floating-point trap this module exists for
    expect(toCents(1.005)).toBe(101);
    expect(toCents(2.675)).toBe(268);
    expect(toCents(0.125)).toBe(13);
    expect(roundMoney(1.005)).toBe(1.01);
  });

  it('rounds halves away from zero for negative amounts and never returns -0', () => {
    expect(toCents(-1.005)).toBe(-101);
    expect(toCents(-0.001)).toBe(0);
    expect(Object.is(toCents(-0.001), 0)).toBe(true);
  });

  it('rounds non-half values to the nearest cent', () => {
    expect(toCents(12.344)).toBe(1234);
    expect(toCents(12.346)).toBe(1235);
    expect(roundMoney(0.1 + 0.2)).toBe(0.3);
  });

  it('adds amounts exactly, unlike plain floating-point addition', () => {
    const tenCents = Array<number>(1000).fill(0.1);
    expect(tenCents.reduce((a, b) => a + b, 0)).not.toBe(100); // plain float sum drifts
    expect(sumMoney(tenCents)).toBe(100);
    expect(sumMoney([0.1, 0.2])).toBe(0.3);
  });

  it('stays exact for large balances', () => {
    expect(sumMoney([999_999_999_999.99, 0.01])).toBe(1_000_000_000_000);
    expect(sumMoney([123_456_789.12, -123_456_789.11])).toBe(0.01);
  });

  it('round-trips every cent value through toCents/fromCents unchanged', () => {
    for (let cents = -100_000; cents <= 100_000; cents += 7) {
      expect(toCents(fromCents(cents))).toBe(cents);
    }
  });
});
