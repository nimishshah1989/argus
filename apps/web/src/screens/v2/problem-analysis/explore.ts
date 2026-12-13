import type { BarSpec } from '../../../ui/chart/chart-spec.js';
import type { PrintedTable } from '../../../ui/v2/domain/printed-table.js';
import { exact } from '../../../ui/v2/format.js';
import type { RankedRow } from '../../../ui/v2/ranked-bars.js';

/** The chart's three switches, as the wireframe draws them: hours, count, often or long. */
export type ExploreMode = 'hours' | 'count' | 'quadrant';

/** How many groups the count bars draw before one rest row, as many as the engine's hours bars. */
export const SHOWN = 16;
const PLAIN_NUMBER = /^-?\d[\d,]*(\.\d+)?$/;

/**
 * Breakdowns per problem group as a bar spec (the "Count" switch), read from the groups table the page already has:
 * the `Breakdowns` column against `Problem group`, most first, every group. Null without those columns.
 */
export function countSpec(groups: PrintedTable | null, title: string): BarSpec | null {
  if (!groups) return null;
  const name = groups.header.findIndex((h) => h.label === 'Problem group');
  const count = groups.header.findIndex((h) => h.label === 'Breakdowns');
  if (name < 0 || count < 0) return null;
  const rows = groups.rows
    .flatMap((row) => {
      const text = row[count]?.text ?? '';
      return PLAIN_NUMBER.test(text)
        ? [{ label: row[name]?.text ?? '', value: Number(text.replace(/,/g, '')) }]
        : [];
    })
    .sort((a, b) => b.value - a.value);
  return {
    kind: 'bar',
    title,
    categoryLabel: groups.header[name]!.label,
    categories: rows.map((r) => r.label),
    series: [{ name: groups.header[count]!.label, values: rows.map((r) => r.value) }],
  };
}

/** The count spec as ranked bars: the first `SHOWN` groups, then one rest row for every breakdown past them. */
export function countRows(spec: BarSpec, restLabel: string): RankedRow[] {
  const values = spec.series[0]?.values ?? [];
  const rows: RankedRow[] = spec.categories.map((label, at) => ({
    key: label,
    label,
    value: values[at] ?? 0,
    valueText: exact(values[at] ?? 0),
  }));
  const rest = rows.slice(SHOWN).reduce((sum, r) => sum + r.value, 0);
  const shown = rows.slice(0, SHOWN);
  return rest > 0
    ? [
        ...shown,
        { key: '__rest', label: restLabel, value: rest, valueText: exact(rest), rest: true },
      ]
    : shown;
}
