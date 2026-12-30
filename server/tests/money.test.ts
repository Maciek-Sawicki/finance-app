import { currencyDigits, fromMills, roundMoney, sumMoney, toMills } from '../libs/utils/money.js';

describe('money', () => {
  it('rounds decimal halves up, where toFixed gets them wrong', () => {
    expect((1.005).toFixed(2)).toBe('1.00'); // the floating-point trap this module exists for
    expect(roundMoney(1.005, 'USD')).toBe(1.01);
    expect(roundMoney(2.675, 'PLN')).toBe(2.68);
    expect(roundMoney(0.125, 'EUR')).toBe(0.13);
  });

  it('rounds halves away from zero for negative amounts and never returns -0', () => {
    expect(roundMoney(-1.005, 'USD')).toBe(-1.01);
    expect(Object.is(roundMoney(-0.001, 'USD'), 0)).toBe(true);
    expect(Object.is(toMills(-0.0001), 0)).toBe(true);
  });

  it('rounds to each currency\'s minor unit', () => {
    expect(currencyDigits('JPY')).toBe(0);
    expect(currencyDigits('PLN')).toBe(2);
    expect(currencyDigits('KWD')).toBe(3);
    expect(roundMoney(1234.5, 'JPY')).toBe(1235);
    expect(roundMoney(0.4, 'JPY')).toBe(0);
    expect(roundMoney(12.3456, 'KWD')).toBe(12.346);
    expect(roundMoney(12.3456, 'PLN')).toBe(12.35);
    expect(roundMoney(0.1 + 0.2, 'USD')).toBe(0.3);
  });

  it('caps 4-decimal units at 3 places and falls back to 2 for an unknown code', () => {
    expect(currencyDigits('CLF')).toBe(3);
    expect(currencyDigits('not-a-code')).toBe(2);
  });

  it('turns any stored amount (up to 3 decimals) into exact integer mills', () => {
    expect(toMills(1.15)).toBe(1150); // 1.15 * 1000 is 1149.9999999999998 in floating point
    expect(toMills(12.346)).toBe(12346);
    expect(toMills(1235)).toBe(1235000);
  });

  it('adds amounts exactly, unlike plain floating-point addition', () => {
    const dimes = Array<number>(1000).fill(0.1);
    expect(dimes.reduce((a, b) => a + b, 0)).not.toBe(100); // plain float sum drifts
    expect(sumMoney(dimes)).toBe(100);
    expect(sumMoney([0.1, 0.2])).toBe(0.3);
    expect(sumMoney([0.001, 0.002, 12.345])).toBe(12.348); // 3-decimal currencies too
  });

  it('stays exact for large balances', () => {
    expect(sumMoney([999_999_999_999.99, 0.01])).toBe(1_000_000_000_000);
    expect(sumMoney([123_456_789.12, -123_456_789.11])).toBe(0.01);
  });

  it('round-trips every mill value through toMills/fromMills unchanged', () => {
    for (let mills = -1_000_000; mills <= 1_000_000; mills += 7) {
      expect(toMills(fromMills(mills))).toBe(mills);
    }
  });
});
