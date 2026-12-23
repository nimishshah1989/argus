import { DEFAULT_PROFILE } from '@uptimo/shared';
import { QUARTER_LINE, withQuarterLines, withQuarterLinesIn } from '@uptimo/shared/quarter-rows';
import type { TextTable } from '@uptimo/shared/quarter-rows';
import { describe, expect, it } from 'vitest';
import { COMPUTERS, runWith } from '../src/index.js';
import { ENGINE_DATA } from './answer-key/fixture.js';

/**
 * The annual "Month by month" with a quarter total line after each quarter (ADR 0323), run on the frozen 11
 * November 2026 key: every line's breakdowns and hours are its months added, and its rates are the "Quarter by
 * quarter" row's, so the two tables never disagree. The engine's own tables stay as the key has them.
 */

const AS_OF = '2026-11-11';

function tablesOf(): TextTable[] {
  const result = runWith(COMPUTERS, { data: ENGINE_DATA, asOf: AS_OF, profile: DEFAULT_PROFILE });
  const found = result.figures.find((figure) => figure.key === 'annual-report');
  const value = found?.value as unknown as { pages: { tables: TextTable[] }[] };
  return value.pages[0]!.tables;
}

const TABLES = tablesOf();
const byTitle = (tables: readonly TextTable[], title: string) =>
  tables.find((table) => table.title === title)!;
const num = (cell: string | undefined) => Number((cell ?? '').replaceAll(',', '').replace('%', ''));

describe('quarter total lines in the annual month table', () => {
  const months = byTitle(TABLES, 'Month by month');
  const quarters = byTitle(TABLES, 'Quarter by quarter');
  const out = withQuarterLines(months, quarters);
  const lines = out.rows.filter((row) => QUARTER_LINE.test(row[0] ?? ''));
  const col = (label: string) => months.header.indexOf(label);

  it('puts one line after each quarter that has started, the running one marked to date', () => {
    expect(lines.map((row) => row[0])).toEqual([
      'Q1 total',
      'Q2 total',
      'Q3 total',
      'Q4 total (to date)',
    ]);
    expect(out.rows.map((row) => row[0]).indexOf('Q1 total')).toBe(3);
    expect(out.rows.at(-1)![0]).toBe('Q4 total (to date)');
    expect(out.rows.length).toBe(months.rows.length + 4);
  });

  it('adds up its own months for breakdowns, downtime and PM hours', () => {
    lines.forEach((line, q) => {
      const own = months.rows.slice(q * 3, q * 3 + 3);
      for (const label of ['Breakdowns', 'Downtime hrs', 'PM hrs']) {
        const sum = own.reduce((total, row) => total + (num(row[col(label)]) || 0), 0);
        expect(num(line[col(label)])).toBeCloseTo(sum, 1);
      }
    });
  });

  it('copies the quarter rates and counts from "Quarter by quarter", never an average of months', () => {
    lines.forEach((line, q) => {
      const row = quarters.rows[q]!;
      for (const label of ['Breakdowns', 'MTTR', 'BD %', 'Availability']) {
        expect(line[col(label)]).toBe(row[quarters.header.indexOf(label)]);
      }
      // Downtime agrees with the quarter table's whole-hour figure.
      expect(Math.round(num(line[col('Downtime hrs')]))).toBeCloseTo(num(row[2]), -1);
      expect(line[col('vs prior month')]).toBe('—');
    });
  });

  it('leaves every other table, and the engine tables themselves, untouched', () => {
    const drawn = withQuarterLinesIn(TABLES);
    drawn.forEach((table, at) => {
      if (table.title !== 'Month by month') expect(table).toBe(TABLES[at]);
    });
    expect(months.rows.some((row) => QUARTER_LINE.test(row[0] ?? ''))).toBe(false);
    expect(withQuarterLines(months, undefined)).toBe(months);
  });
});
