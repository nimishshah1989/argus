import type { MixedSpec } from '../../../ui/chart/chart-spec.js';
import type { TableModel } from '../../../ui/v2/domain/engine-table.js';

export type ExpansionWords = { title: string; category: string; total: string };

/** Under this many years with machines there is no story of growth to draw. */
const FEWEST_YEARS = 3;

/**
 * Bhavin's expansion timeline: machines added per year (from the register's Year column), stacked by Segment, with the
 * fleet so far as a line on the right axis. Years with nothing added between the first and last stay in, as gaps on the
 * bars and a flat line. A row with no four-digit year is left out; under three years with machines, or no table with
 * both columns, gives null.
 */
export function expansionSpec(
  tables: readonly TableModel[],
  words: ExpansionWords,
): MixedSpec | null {
  const table = tables.find((t) => {
    const labels = t.header.map((h) => h.label);
    return labels.includes('Year') && labels.includes('Segment');
  });
  if (!table) return null;
  const counts = countsOf(table);
  const years = [...new Set([...counts.values()].flatMap((m) => [...m.keys()]))];
  if (years.length < FEWEST_YEARS) return null;
  const [first, last] = [Math.min(...years), Math.max(...years)];
  const all = Array.from({ length: last - first + 1 }, (_, i) => first + i);
  const segments = [...counts.entries()].sort(
    (a, b) => sum(b[1]) - sum(a[1]) || a[0].localeCompare(b[0]),
  );
  let running = 0;
  const fleet = all.map((y) => (running += segments.reduce((n, [, m]) => n + (m.get(y) ?? 0), 0)));
  return {
    kind: 'mixed',
    title: words.title,
    categoryLabel: words.category,
    categories: all.map(String),
    bars: segments.map(([name, m]) => ({ name, values: all.map((y) => m.get(y)) })),
    line: { name: words.total, values: fleet },
    legend: true,
  };
}

const sum = (m: Map<number, number>) => [...m.values()].reduce((n, v) => n + v, 0);

/** Machines per segment per year, from the table's Segment and Year columns; rows with no four-digit year skipped. */
function countsOf(table: TableModel): Map<string, Map<number, number>> {
  const year = table.header.findIndex((h) => h.label === 'Year');
  const segment = table.header.findIndex((h) => h.label === 'Segment');
  const counts = new Map<string, Map<number, number>>();
  for (const row of table.rows) {
    const y = Number(String(row[year]?.sort ?? '').trim());
    if (!Number.isInteger(y) || y < 1900 || y > 2200) continue;
    const s = String(row[segment]?.text ?? '').trim() || '—';
    const bySeg = counts.get(s) ?? new Map<number, number>();
    bySeg.set(y, (bySeg.get(y) ?? 0) + 1);
    counts.set(s, bySeg);
  }
  return counts;
}
