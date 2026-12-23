import { DEFAULT_PROFILE } from '@uptimo/shared';
import { describe, expect, it } from 'vitest';
import { run } from '../src/index.js';
import { firstRecordDay } from '../src/analytics/availability.js';
import { MANY_YEARS } from './many-years/fixture.js';
import { AS_OF_ENGINE } from './many-years/hand.js';

/** ADR 0321: the run names the plant day of its first record, so a month chart can mark the part month it starts in. */
describe('the first record day', () => {
  it('is the earliest report, ticket or task day up to the run date', () => {
    const day = firstRecordDay(MANY_YEARS, AS_OF_ENGINE);
    const reports = MANY_YEARS.reports.map((r) => r.date).sort();
    expect(day).toBeDefined();
    expect(day! <= reports[0]!).toBe(true);
    expect(firstRecordDay(MANY_YEARS, '1999-01-01')).toBeUndefined();
  });

  it('comes back with the run, beside the years', () => {
    const result = run(MANY_YEARS, AS_OF_ENGINE, DEFAULT_PROFILE);
    expect(result.firstDay).toBe(firstRecordDay(MANY_YEARS, AS_OF_ENGINE));
    expect(result.firstDay?.slice(0, 4)).toBe(String(result.years?.[0]));
  });
});
