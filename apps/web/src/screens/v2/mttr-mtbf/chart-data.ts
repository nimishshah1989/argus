import type { BarSpec } from '../../../ui/chart/chart-spec.js';
import { levelOf, type HeatMatrixData } from '../../../ui/v2/domain/heat-matrix.js';
import { fill } from '../../../i18n/fill.js';
import { combo, worstFirst, type Explore, type ExploreState } from './model.js';

/** A ranking longer than this shows its worst rows; the whole list stays in All the numbers. */
export const TOP = 15;

/** The words the chart needs, already in the reader's language. */
export type ChartWords = {
  title: string;
  measure: string;
  group: string;
  heatCell: string;
  noValue: string;
};

/**
 * The ranking as one bar chart: worst first, each Fix-first member lit (`danger`) and the rest grey (`muted`), the
 * engine's own figures as the bar values. Null when the state has no ranking.
 */
export function rankSpec(
  explore: Explore,
  state: ExploreState,
  lit: readonly string[],
  words: ChartWords,
): { spec: BarSpec; total: number; plant: string | null } | null {
  const ranking = explore.rank[combo(state.group, state.measure)];
  if (!ranking) return null;
  const rows = worstFirst(ranking.items, state.measure).slice(0, TOP);
  const on = new Set(lit);
  return {
    spec: {
      kind: 'bar',
      title: words.title,
      categoryLabel: words.group,
      categories: rows.map((row) => row.chip?.label ?? row.name),
      series: [
        {
          name: words.measure,
          values: rows.map((row) => row.value),
          tones: rows.map((row) => (on.has(`${state.group}:${row.name}`) ? 'danger' : 'muted')),
        },
      ],
      horizontal: true,
      ...(state.measure === 'bd' || state.measure === 'pm' ? { unit: '%' } : {}),
    },
    total: ranking.items.length,
    plant: ranking.plant?.shown ?? null,
  };
}

/** The by-month grid as a heat matrix: every printed figure kept, tinted by weight against the grid's own range. */
export function heatOf(
  explore: Explore,
  state: ExploreState,
  words: ChartWords,
): HeatMatrixData | null {
  const grid = explore.month[combo(state.group, state.measure)];
  if (!grid) return null;
  const values = grid.rows.flatMap((row) =>
    row.cells.flatMap((c) => (c.value === null ? [] : [c.value])),
  );
  const [min, max] = [Math.min(...values), Math.max(...values)];
  const root = state.measure === 'hours';
  return {
    id: `explore-${state.group}-${state.measure}`,
    title: words.title,
    header: { first: words.group, cells: grid.months, plain: [] },
    rows: grid.rows.map((row) => ({
      head: row.chip ? row.chip.label : row.name,
      ...(row.chip ? { chip: row.chip } : {}),
      cells: row.cells.map((cell, at) => ({
        text: cell.shown,
        level: cell.value === null ? null : levelOf(cell.value, min, max, root),
        name: fill(words.heatCell, {
          row: row.name,
          column: grid.months[at] ?? '',
          value: cell.value === null ? words.noValue : cell.shown,
        }),
      })),
      plain: [],
    })),
  };
}
