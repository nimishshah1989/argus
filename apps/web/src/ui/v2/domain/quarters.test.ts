import { describe, expect, it } from 'vitest';
import type { PrintedCell, PrintedTable } from './printed-table.js';
import {
  averageOf,
  cellValue,
  takesQuarters,
  withQuarters,
  type QuarterWords,
} from './quarters.js';

const words: QuarterWords = {
  quarter: (n, yy) => (yy ? `Q${n} ${yy} avg/month` : `Q${n} avg/month`),
  soFar: (label) => `${label} (so far)`,
  whole: (years) => (years > 1 ? 'Period avg/month' : 'Year avg/month'),
  note: 'per month',
};

const num = (text: string): PrintedCell => ({
  text,
  sort: /\d/.test(text) ? Number(text.replace(/,/g, '')) : -1,
  chips: [],
});
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

function table(
  title: string,
  months: string[],
  values: string[],
  extra: string[] = [],
): PrintedTable {
  return {
    title,
    header: [
      { label: 'Cell', numeric: false },
      ...months.map((label) => ({ label, numeric: true })),
      ...extra.map((label) => ({ label, numeric: true })),
    ],
    rows: [
      [
        { text: 'Cell 1', sort: 'Cell 1', chips: [] },
        ...values.map(num),
        ...extra.map(() => num('0')),
      ],
    ],
    chips: [],
  };
}

const labels = (t: PrintedTable) => t.header.map((h) => h.label);
const row = (t: PrintedTable) => t.rows[0]!.map((c) => c.text);

describe('quarter averages on month tables (ADR 0322)', () => {
  it('a full year: each quarter is the average per month of its three months, then the year', () => {
    const given = table(
      'Month-on-Month — PM Hours by Cell (2025)',
      MONTHS,
      ['3', '6', '9', '1', '2', '3', '—', '—', '—', '10', '20', '30'],
      ['Total'],
    );
    const out = withQuarters(
      given,
      { asOf: '2025-12-31', firstDay: '2025-01-01', year: 2025 },
      words,
    );
    expect(labels(out).slice(-5)).toEqual([
      'Q1 avg/month',
      'Q2 avg/month',
      'Q3 avg/month',
      'Q4 avg/month',
      'Year avg/month',
    ]);
    // 3+6+9 = 18 / 3; dashes are zeros; (18+6+0+60) / 12 = 7.
    expect(row(out).slice(-5)).toEqual(['6', '2', '0', '20', '7']);
    expect(out.header.slice(-5).every((h) => h.summary && h.numeric)).toBe(true);
    expect(out.note).toBe('per month');
  });

  it('months before the first record and after the run are not counted; the run quarter and year say so far', () => {
    const given = table('Month-on-Month — # Breakdowns Handled', MONTHS, [
      '—',
      '—',
      '—',
      '—',
      '—',
      '—',
      '—',
      '—',
      '—',
      '—',
      '4',
      '—',
    ]);
    const out = withQuarters(
      given,
      { asOf: '2025-12-10', firstDay: '2025-11-15', year: 2025 },
      words,
    );
    // Only Nov and Dec count: one quarter, (4 + 0) / 2 = 2.
    expect(labels(out).slice(-2)).toEqual(['Q4 avg/month (so far)', 'Year avg/month (so far)']);
    expect(row(out).slice(-2)).toEqual(['2', '2']);
  });

  it('averages print with a decimal when the months do', () => {
    const given = table('PM hours', MONTHS.slice(0, 3), ['10.0', '20.5', '9.5']);
    const out = withQuarters(
      given,
      { asOf: '2025-03-31', firstDay: '2025-01-01', year: 2025 },
      words,
    );
    expect(row(out).slice(-2)).toEqual(['13.3', '13.3']);
  });

  it('a month with no records is left out, not counted as zero', () => {
    const given = table('Month-on-Month — BD Hours Handled', MONTHS.slice(0, 3), [
      '10',
      'no records',
      '20',
    ]);
    const out = withQuarters(
      given,
      { asOf: '2025-03-31', firstDay: '2025-01-01', year: 2025 },
      words,
    );
    expect(row(out).slice(-2)).toEqual(['15', '15']);
  });

  it('across years a quarter keeps its year and the last column is the period', () => {
    const months = ['Nov 25', 'Dec 25', 'Jan 26', 'Feb 26'];
    const given = table('Breakdown map', months, ['2', '4', '5', '7']);
    const out = withQuarters(
      given,
      { asOf: '2026-02-20', firstDay: '2025-11-03', year: 2026 },
      words,
    );
    expect(labels(out).slice(-3)).toEqual([
      'Q4 25 avg/month',
      'Q1 26 avg/month (so far)',
      'Period avg/month (so far)',
    ]);
    expect(row(out).slice(-3)).toEqual(['3', '6', '4.5']);
  });

  it("leaves rate tables, stock tables and the old software's own quarters alone", () => {
    const days = { asOf: '2025-12-31', firstDay: '2025-01-01', year: 2025 };
    const twelve = MONTHS.map(() => '1');
    for (const title of [
      'Month-on-Month — BD % and PM % (2025)',
      'MTTR by month',
      'Machines added month by month',
    ])
      expect(takesQuarters(table(title, MONTHS, twelve), days.year)).toBe(false);
    const old = table('Month-on-Month', MONTHS, twelve, ['Q1 Avg']);
    expect(withQuarters(old, days, words)).toBe(old);
  });

  it("gives no quarters without the read's days, or with fewer than three months", () => {
    const given = table(
      'PM hours',
      MONTHS,
      MONTHS.map(() => '1'),
    );
    expect(withQuarters(given, null, words)).toBe(given);
    expect(takesQuarters(table('PM hours', ['Jan', 'Feb'], ['1', '2']), 2025)).toBe(false);
  });

  it('reads cells: a dash is zero, no records and blanks are nothing', () => {
    expect(cellValue(num('—'))).toBe(0);
    expect(cellValue(num('no records'))).toBeNull();
    expect(cellValue(num(''))).toBeNull();
    expect(cellValue(num('1,234.5'))).toBe(1234.5);
    // The BD hours table glues each month's share of the year to its hours: the hours are the value.
    expect(cellValue({ text: '11.8 (0.4%)', sort: 11.8, chips: [] })).toBe(11.8);
    expect(averageOf([null, null])).toBeNull();
  });
});
