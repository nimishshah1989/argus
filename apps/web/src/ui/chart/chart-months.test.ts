import { describe, expect, it } from 'vitest';
import type { ChartSpec } from './chart-spec.js';
import { fitMonths, isMonthAxis, type MonthDays } from './chart-months.js';
import { tableView } from './chart-table.js';

/** ADR 0321 (Nimish, 23 Dec 2026): a month axis runs from the first month with data to the last; part months are named. */
const MONTHS = ['Oct 25', 'Nov 25', 'Dec 25', 'Jan 26', 'Feb 26', 'Mar 26', 'Apr 26'];
type Line = Extract<ChartSpec, { kind: 'line' }>;
const line = (a: (number | undefined)[], b: (number | undefined)[]): Line => ({
  kind: 'line',
  title: 'Plant MTTR and MTBF by month',
  categoryLabel: 'Month',
  categories: MONTHS,
  series: [
    { name: 'MTTR', values: a },
    { name: 'MTBF', values: b },
  ],
});
const u = undefined;
const categories = (spec: ChartSpec) => ('categories' in spec ? spec.categories : []);

describe('a month axis holds only the months with data', () => {
  it('drops the empty months at both ends, keeps a gap in the middle and keeps a zero', () => {
    const spec = fitMonths(line([u, u, 1.3, u, 0, 1.6, u], [u, u, 1100, u, 500, 620, u]));
    expect(categories(spec)).toEqual(['Dec 25', 'Jan 26', 'Feb 26', 'Mar 26']);
    expect(spec.kind === 'line' && spec.series.map((s) => s.values)).toEqual([
      [1.3, u, 0, 1.6],
      [1100, u, 500, 620],
    ]);
  });

  it('reads null as no value, as the engine sends it', () => {
    const empty = null as unknown as undefined;
    expect(
      categories(fitMonths(line([empty, 2, 3, 4, 5, 6, 7], [empty, 1, 1, 1, 1, 1, 1]))),
    ).toEqual(MONTHS.slice(1));
  });

  it('leaves a chart whose categories are not months, or that has no value at all, as it was', () => {
    const cells: ChartSpec = {
      ...line([u, 1, 2], [u, 1, 2]),
      categories: ['Cell A', 'Cell B', 'Cell C'],
    };
    expect(fitMonths(cells)).toEqual(cells);
    const none = line([u, u, u, u, u, u, u], [u, u, u, u, u, u, u]);
    expect(fitMonths(none)).toEqual(none);
  });

  it('cuts a mixed chart’s bars and line, and the numbers table lists the same months', () => {
    const mixed: ChartSpec = {
      kind: 'mixed',
      title: 'Breakdowns and hours',
      categoryLabel: 'Month',
      categories: MONTHS,
      bars: [{ name: 'Breakdowns', values: [u, 4, 5, 6, u, u, u] }],
      line: { name: 'Hours', values: [u, 2, 3, 4, u, u, u] },
    };
    expect(categories(fitMonths(mixed))).toEqual(['Nov 25', 'Dec 25', 'Jan 26']);
    expect(tableView(mixed).categories).toEqual(['Nov 25', 'Dec 25', 'Jan 26']);
  });

  it('knows a month axis by its labels: "Jan", "Jan 25", "Jan 2026", the old "Dec*" and a named part', () => {
    expect(isMonthAxis(['Jan', 'Feb', 'Mar*'])).toBe(true);
    expect(isMonthAxis(['Jan 2026', 'Feb 2026', 'Mar 2026 (so far)'])).toBe(true);
    expect(isMonthAxis(['Jan 25', 'Feb 25'])).toBe(false);
    expect(isMonthAxis(['1', '2', '3'])).toBe(false);
  });
});

describe('a month the records cover only part of is named', () => {
  const days: MonthDays = { asOf: '2026-04-23', firstDay: '2025-12-12', year: 2026 };
  const spec = line([u, u, 1.3, 1.8, 1.3, 2, 1.6], [u, u, 1100, 500, 520, 470, 580]);

  it('reads "(part)" on a first month begun late and "(so far)" on the run’s own month', () => {
    expect(categories(fitMonths(spec, days))).toEqual([
      'Dec 25 (part)',
      'Jan 26',
      'Feb 26',
      'Mar 26',
      'Apr 26 (so far)',
    ]);
    expect(tableView(spec, days).categories.at(0)).toBe('Dec 25 (part)');
  });

  it('drops the months before the first record even where a chart counts them as 0 (the annual report)', () => {
    const counts = line([0, 0, 4, 6, 5, 7, 3], [0, 0, 2, 3, 2, 4, 1]);
    expect(categories(fitMonths(counts, days))).toEqual([
      'Dec 25 (part)',
      'Jan 26',
      'Feb 26',
      'Mar 26',
      'Apr 26 (so far)',
    ]);
    // Without the first record, a 0 is a value and stays.
    expect(categories(fitMonths(counts))).toEqual(MONTHS);
  });

  it('names neither when the records start on the 1st and the run date is a month’s last day', () => {
    const whole = { asOf: '2026-04-30', firstDay: '2025-12-01', year: 2026 };
    expect(categories(fitMonths(spec, whole))).toEqual([
      'Dec 25',
      'Jan 26',
      'Feb 26',
      'Mar 26',
      'Apr 26',
    ]);
  });

  it('reads a label with no year in the read’s own year, and never marks the old tool’s starred month again', () => {
    const year: ChartSpec = {
      ...line([1, 2, 3, 4], [1, 2, 3, 4]),
      categories: ['Jan', 'Feb', 'Mar', 'Apr*'],
    };
    const april = { asOf: '2026-04-23', firstDay: '2026-01-05', year: 2026 };
    expect(categories(fitMonths(year, april))).toEqual(['Jan (part)', 'Feb', 'Mar', 'Apr*']);
    const before = { asOf: '2026-04-23', year: 2025 };
    expect(categories(fitMonths(year, before))).toEqual(['Jan', 'Feb', 'Mar', 'Apr*']);
  });
});
