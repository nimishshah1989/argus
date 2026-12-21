import { DEFAULT_PROFILE } from '@uptimo/shared';
import { describe, expect, it } from 'vitest';
import { runWith } from '../src/index.js';
import { COMPUTERS } from '../src/analytics/computers.js';
import { MANY_YEARS } from './many-years/fixture.js';
import { AS_OF_ONE_COMPUTER, HAND } from './many-years/hand.js';

/**
 * Bhaven's review row 66 (21 Dec): the manpower table and its "% of Total" read the years picked, as the old
 * platform read its one-year log. Over a plant's whole history the shares summed to 26% where his file's summed to
 * 87%. In the many-years fixture, 2026 alone holds 148 failures: Person 1 has 100 (192 h), Person 2 has 48 (96 h).
 */
const manpowerRows = (span: { from: string; to: string }) => {
  const key = 'a4-manpower';
  const figure = runWith(
    { [key]: COMPUTERS[key]! },
    { data: MANY_YEARS, asOf: AS_OF_ONE_COMPUTER, profile: DEFAULT_PROFILE, span },
  ).figures.find((entry) => entry.key === key)!;
  const value = figure.value as unknown as {
    pages: { tables: { title: string; rows: string[][] }[] }[];
  };
  return value.pages[0]!.tables.find((table) => table.title === 'Manpower Table')!.rows;
};

describe('the manpower table over the years picked', () => {
  it('counts only the picked year, and its shares are of that year', () => {
    const rows = manpowerRows({ from: HAND['2026'].from, to: HAND['2026'].to });
    expect(rows.map((row) => [row[0], row[2], row[3], row[8]])).toEqual([
      ['Person 1', '100', '192.00', '67.57%'],
      ['Person 2', '48', '96.00', '32.43%'],
    ]);
  });
});
