import { describe, expect, it } from 'vitest';
import type { TFunction } from 'i18next';
import { nextDays, nthOf, quickOf, quickRepeat, rangeFor, sayRepeat } from './model.js';

const t = ((key: string, vars?: Record<string, unknown>) =>
  vars
    ? `${key}(${Object.entries(vars)
        .map(([k, v]) => `${k}=${String(v)}`)
        .join(',')})`
    : key) as unknown as TFunction;
const show = (d: string) => d;

describe('plant task repeat words (ADR 0450)', () => {
  it('words the quick choices from the start day, as a calendar does', () => {
    // Friday 1 Jan 2027 is the first Friday of the month.
    expect(quickRepeat('weekly', '2027-01-01')).toEqual({
      every: 'week',
      interval: 1,
      days: [5],
      ends: { never: true },
    });
    expect(quickRepeat('monthlyNth', '2027-01-01')).toMatchObject({ on: { nth: 1, weekday: 5 } });
    expect(quickRepeat('monthlyDay', '2027-01-29')).toMatchObject({ on: { day: 29 } });
    expect(nthOf('2027-01-29')).toBe(-1);
  });

  it('knows a custom rule from a quick one', () => {
    expect(quickOf(quickRepeat('daily', '2027-01-01'), '2027-01-01')).toBe('daily');
    expect(
      quickOf({ every: 'week', interval: 2, days: [1, 5], ends: { never: true } }, '2027-01-01'),
    ).toBe('custom');
  });

  it('says the rule back with its end', () => {
    expect(
      sayRepeat(
        { every: 'week', interval: 1, days: [5, 1], ends: { count: 4 } },
        '2027-01-01',
        t,
        show,
      ),
    ).toBe('repeat.say.week(days=weekday.short.1, weekday.short.5), repeat.say.count(n=4)');
    expect(sayRepeat({ every: 'none' }, '2027-01-01', t, show)).toBe(
      'repeat.say.none(day=2027-01-01)',
    );
  });

  it('lists the next days and the page ranges', () => {
    expect(nextDays({ every: 'day', interval: 2, ends: { count: 3 } }, '2027-01-01')).toEqual([
      '2027-01-01',
      '2027-01-03',
      '2027-01-05',
    ]);
    expect(rangeFor('week', '2027-01-01')).toEqual({ from: '2026-12-28', to: '2027-01-03' });
    expect(rangeFor('past', '2027-01-01').from).toBe('2026-12-02');
  });
});
