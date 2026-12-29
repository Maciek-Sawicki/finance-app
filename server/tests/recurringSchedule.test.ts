import { calculateNextDate } from '../services/recurringSchedule.js';

type Rule = Parameters<typeof calculateNextDate>[0];

const next = (frequency: string, from: string, customInterval: Record<string, unknown> = {}) =>
  calculateNextDate({ frequency, nextDueDate: new Date(from), customInterval } as unknown as Rule).toISOString().slice(0, 10);

describe('recurringSchedule.calculateNextDate', () => {
  it.each([
    ['daily', '2026-12-31', '2027-01-01'],
    ['weekly', '2026-12-28', '2027-01-04'],
    ['biweekly', '2026-02-20', '2026-03-06'],
    ['monthly', '2026-01-15', '2026-02-15'],
    ['quarterly', '2026-11-30', '2027-02-28'],
    ['yearly', '2028-02-29', '2029-02-28'],
  ])('%s from %s -> %s', (frequency, from, expected) => {
    expect(next(frequency, from)).toBe(expected);
  });

  it('clamps a month-end date instead of overflowing into the month after (Jan 31 -> Feb 28, not Mar 3)', () => {
    expect(next('monthly', '2026-01-31')).toBe('2026-02-28');
    expect(next('custom', '2026-01-31', { everyXMonths: 1 })).toBe('2026-02-28');
  });


  it.each([
    [{ everyXDays: 10 }, '2026-01-25', '2026-02-04'],
    [{ everyXWeeks: 2 }, '2026-01-01', '2026-01-15'],
    [{ everyXMonths: 2 }, '2026-12-10', '2027-02-10'],
  ])('custom %j from %s -> %s', (customInterval, from, expected) => {
    expect(next('custom', from, customInterval)).toBe(expected);
  });

  it('dayOfMonth lands on that day of the next month, clamped - February is never skipped', () => {
    expect(next('custom', '2026-01-31', { dayOfMonth: 31 })).toBe('2026-02-28');
    expect(next('custom', '2026-01-31', { dayOfMonth: 15 })).toBe('2026-02-15');
    expect(next('custom', '2026-02-28', { dayOfMonth: 31 })).toBe('2026-03-31');
  });

  it('dayOfWeek + weekOfMonth picks that weekday of the following month, across a year boundary too', () => {
    expect(next('custom', '2026-01-05', { dayOfWeek: 'Monday', weekOfMonth: 'First' })).toBe('2026-02-02');
    expect(next('custom', '2026-01-05', { dayOfWeek: 'Friday', weekOfMonth: 'Last' })).toBe('2026-02-27');
    expect(next('custom', '2026-01-05', { dayOfWeek: 'Sunday', weekOfMonth: 'Third' })).toBe('2026-02-15');
    expect(next('custom', '2026-12-07', { dayOfWeek: 'Monday', weekOfMonth: 'First' })).toBe('2027-01-04');
  });

  it('throws rather than returning a date that does not move forward', () => {
    expect(() => next('custom', '2026-01-01', {})).toThrow();
    expect(() => next('hourly', '2026-01-01')).toThrow();
  });
});
