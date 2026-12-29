import { calculateNextDate } from '../services/recurringSchedule.js';

type Rule = Parameters<typeof calculateNextDate>[0];

const next = (frequency: string, from: string, customInterval: Record<string, unknown> = {}, anchorDay?: number) =>
  calculateNextDate({ frequency, nextDueDate: new Date(from), customInterval, anchorDay } as unknown as Rule)
    .toISOString().slice(0, 10);

// Follows a rule through several steps, the way processDue does.
const chain = (frequency: string, from: string, steps: number, anchorDay?: number, customInterval = {}) => {
  const result = [from];
  for (let i = 0; i < steps; i++) result.push(next(frequency, result[result.length - 1]!, customInterval, anchorDay));
  return result;
};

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

  it('returns to the anchor day after a short month instead of drifting', () => {
    expect(chain('monthly', '2026-01-31', 4, 31)).toEqual(['2026-01-31', '2026-02-28', '2026-03-31', '2026-04-30', '2026-05-31']);
    expect(chain('quarterly', '2025-11-30', 2, 30)).toEqual(['2025-11-30', '2026-02-28', '2026-05-30']);
    expect(chain('custom', '2026-01-30', 2, 30, { everyXMonths: 1 })).toEqual(['2026-01-30', '2026-02-28', '2026-03-30']);
  });

  it('a yearly Feb 29 rule lands on Feb 28 in common years and Feb 29 again in the next leap year', () => {
    expect(chain('yearly', '2028-02-29', 4, 29)).toEqual(['2028-02-29', '2029-02-28', '2030-02-28', '2031-02-28', '2032-02-29']);
  });

  it('rules without an anchor day (saved before it existed) keep the old step-from-current behavior', () => {
    expect(chain('monthly', '2026-01-31', 2)).toEqual(['2026-01-31', '2026-02-28', '2026-03-28']);
  });

  it('day/week-based schedules ignore the anchor day', () => {
    expect(next('weekly', '2026-01-31', {}, 15)).toBe('2026-02-07');
    expect(next('custom', '2026-01-31', { dayOfMonth: 10 }, 31)).toBe('2026-02-10');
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
