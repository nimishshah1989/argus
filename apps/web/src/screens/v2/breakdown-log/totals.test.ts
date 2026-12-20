import { describe, expect, it } from 'vitest';
import { en } from '@uptimo/shared/i18n';
import { totalTiles } from './pulse-cards.js';
import { NO_DETAIL, type PrintedLog } from './serve.js';
import { pulseOf, totalsOf } from './pulse.js';

const row = (date: string, hours: string, code: string) => [
  '👁',
  '1',
  'BD-0001',
  date,
  '1',
  'VC-1',
  'Spindle',
  'Person 1',
  hours,
  code,
];
const log: PrintedLog = {
  header: [],
  rows: [
    row('14-12-2026', '2', 'E'),
    row('14-12-2026', '1.5', 'M'),
    row('13-12-2026', '—', 'NO DT'),
    row('12-12-2026', '6', 'PM'),
  ],
  ticketIds: [],
  rowCount: 4,
  detail: [
    NO_DETAIL,
    NO_DETAIL,
    { ...NO_DETAIL, noDt: true, recordedHours: 0.75 },
    { ...NO_DETAIL, recordedHours: 6 },
  ],
  codes: [],
};
const t = ((key: string, values?: Record<string, unknown>) =>
  ((en as Record<string, string>)[key] ?? key).replace(/{{(\w+)}}/g, (_, k: string) =>
    String(values?.[k] ?? ''),
  )) as never;

/** Bhaven's review row 52: the old dashboard's three cards on the Breakdown log. */
describe("the Breakdown log's three totals", () => {
  it('counts NO DT as a breakdown with no downtime, sums its recorded hours apart, and leaves PM out', () => {
    expect(totalsOf(log)).toEqual({ count: 3, hours: 3.5, noDtHours: 0.75, noDtCount: 1 });
  });

  it('draws three cards in the old order, the NO DT card saying how many entries', () => {
    const tiles = totalTiles(pulseOf(log)!, t);
    expect(tiles.map((tile) => tile.label)).toEqual([
      'Total breakdowns',
      'Total downtime',
      'Breakdown hours with no downtime',
    ]);
    expect(tiles.map((tile) => tile.value)).toEqual(['3', '3 h 30 min', '45 min']);
    expect(tiles[2]!.meaning).toContain('1 NO DT');
  });
});
