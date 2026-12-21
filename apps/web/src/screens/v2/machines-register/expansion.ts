import type { MixedSpec } from '../../../ui/chart/chart-spec.js';
import type { TableModel } from '../../../ui/v2/domain/engine-table.js';

export type ExpansionWords = {
  title: string;
  category: string;
  total: string;
  /** "and {{n}} more", under a year's list when it is longer than the tooltip shows. */
  more?: (n: number) => string;
};

/**
 * A year's machines listed in the tooltip at most, across all its segments; the rest are counted. The tooltip stays
 * inside the chart, so a long list was cut off at the chart's edge (Bhaven's review row 35, 21 Dec): the full list of a
 * year is the table under the chart (`addedInYear`).
 */
const TIP_LINES = 12;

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
  const table = timelineTable(tables);
  if (!table) return null;
  const counts = countsOf(table);
  const added = addedOf(table);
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
    bars: segments.map(([name, m], at) => ({
      name,
      values: all.map((y) => m.get(y)),
      details: all.map((y) =>
        linesOf(added.get(`${name}|${y}`), budgetOf(segments, added, y, at), words.more),
      ),
    })),
    line: { name: words.total, values: fleet },
    legend: true,
  };
}

/** The lines a segment may list for a year: what the segments above it in the stack left of `TIP_LINES`. */
function budgetOf(
  segments: readonly (readonly [string, Map<number, number>])[],
  added: Map<string, string[]>,
  year: number,
  at: number,
): number {
  const used = segments
    .slice(0, at)
    .reduce((n, [name]) => n + Math.min(added.get(`${name}|${year}`)?.length ?? 0, TIP_LINES), 0);
  return Math.max(TIP_LINES - used, 0);
}

/** A segment's machines for the tooltip, the first `room` then "and N more". */
function linesOf(
  names: readonly string[] | undefined,
  room: number,
  more: ExpansionWords['more'],
): string[] | undefined {
  if (!names || names.length === 0) return undefined;
  if (names.length <= room) return [...names];
  const rest = names.length - room;
  return [...names.slice(0, room), more ? more(rest) : `+${rest}`];
}

/** The years the register's machines were added in, newest first. */
export function addedYears(tables: readonly TableModel[]): number[] {
  const table = timelineTable(tables);
  if (!table) return [];
  const year = table.header.findIndex((h) => h.label === 'Year');
  const seen = new Set(table.rows.map((row) => yearOf(row[year])).filter((y) => y !== null));
  return [...seen].sort((a, b) => b - a);
}

/** The register's table cut to the machines added in one year: every column, so nothing is left out of the list. */
export function addedInYear(
  tables: readonly TableModel[],
  year: number,
  title: string,
): TableModel | null {
  const table = timelineTable(tables);
  if (!table) return null;
  const at = table.header.findIndex((h) => h.label === 'Year');
  const rows = table.rows.filter((row) => yearOf(row[at]) === year);
  return {
    ...table,
    id: `${table.id}-added-${year}`,
    title,
    rows,
    chips: [],
    words: { ...table.words, title },
  };
}

const timelineTable = (tables: readonly TableModel[]) =>
  tables.find((t) => {
    const labels = t.header.map((h) => h.label);
    return labels.includes('Year') && labels.includes('Segment');
  });

/** A row's four-digit year from the Year column, or null. */
function yearOf(cell: TableModel['rows'][number][number] | undefined): number | null {
  const y = Number(String(cell?.sort ?? '').trim());
  return Number.isInteger(y) && y >= 1900 && y <= 2200 ? y : null;
}

const textOf = (cell: TableModel['rows'][number][number] | undefined): string =>
  String(cell?.text ?? '').trim();

/** "Machine ID · Model" of each machine by `segment|year`, in the table's order (the machines added that year). */
function addedOf(table: TableModel): Map<string, string[]> {
  const at = (label: string) => table.header.findIndex((h) => h.label === label);
  const [year, segment, model] = [at('Year'), at('Segment'), at('Model')];
  const id = Math.max(at('Machine ID'), at('DG ID'));
  const out = new Map<string, string[]>();
  for (const row of table.rows) {
    const y = yearOf(row[year]);
    if (y === null) continue;
    const name = [textOf(row[id]), textOf(row[model])].filter((part) => part !== '').join(' · ');
    const key = `${textOf(row[segment]) || '—'}|${y}`;
    out.set(key, [...(out.get(key) ?? []), name || '—']);
  }
  return out;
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
