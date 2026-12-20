import { DEFAULT_PROFILE } from '@uptimo/shared';
import { describe, expect, it } from 'vitest';
import { COMPUTERS, runWith } from '../src/index.js';
import { ENGINE_DATA } from './answer-key/fixture.js';

type Other = { groups: string[]; rows: string[][]; rowTicketIds: string[]; group: string[] };
type Log = {
  pages: { tables: { rows: string[][]; rowTicketIds: string[] }[] }[];
  extra: { rows: { recordedHours: number; noDt: boolean }[]; other?: Other };
};

const log = (): Log => {
  const result = runWith({ 'breakdown-log': COMPUTERS['breakdown-log']! } as never, {
    data: ENGINE_DATA,
    asOf: '2026-11-11',
    profile: DEFAULT_PROFILE,
  });
  return result.figures.find((f) => f.key === 'breakdown-log')!.value as unknown as Log;
};

/** Bhaven's review rows 52 and 57 (ADR 0213): what the log sends beside its page. */
describe('the Breakdown log beside its page', () => {
  it("keeps the other machines' breakdowns apart, by category, numbered per category, newest first", () => {
    const { pages, extra } = log();
    const other = extra.other!;
    expect(other.rows.length).toBeGreaterThan(0);
    expect(other.group).toHaveLength(other.rows.length);
    expect(other.rowTicketIds).toHaveLength(other.rows.length);
    expect(other.groups).toEqual([...new Set(other.group)].sort());
    expect(other.groups).not.toContain('');
    // Never in the production log as well.
    const cnc = new Set(pages[0]!.tables[0]!.rowTicketIds);
    expect(other.rowTicketIds.some((id) => cnc.has(id))).toBe(false);
    for (const group of other.groups) {
      const numbers = other.rows
        .filter((_, i) => other.group[i] === group)
        .map((r) => Number(r[1]));
      expect(numbers).toEqual([...numbers].sort((a, b) => b - a));
      expect(Math.min(...numbers)).toBe(1);
    }
  });

  it('sends the hours each row recorded and whether it is NO DT, a NO DT row its own recorded time', () => {
    const { pages, extra } = log();
    const rows = pages[0]!.tables[0]!.rows;
    rows.forEach((row, i) => {
      expect(extra.rows[i]!.noDt).toBe(row[9] === 'NO DT');
      if (row[8] !== '—') expect(extra.rows[i]!.recordedHours).toBeCloseTo(Number(row[8]), 2);
    });
    expect(extra.rows.some((r) => r.noDt && r.recordedHours > 0)).toBe(true);
  });
});
