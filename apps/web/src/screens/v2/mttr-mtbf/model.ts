import type { EntityChipProps } from '../../../ui/v2/entity-chip.js';

/**
 * The Breakdown explorer's one chart (ADR 0072 decision 4, wireframe S09): a measure switch, a group switch and a
 * ranking or by-month view. Pure state: which combinations the engine's pages can draw, what a press changes, and
 * the preset each merged screen (S07, S08, S20) opens with. The screen only prints what this decides.
 */

export const MEASURES = ['hours', 'count', 'mttr', 'mtbf', 'bd', 'pm'] as const;
export const GROUPS = ['category', 'cell', 'age', 'machine', 'shift'] as const;
export const VIEWS = ['rank', 'month'] as const;

export type Measure = (typeof MEASURES)[number];
export type Group = (typeof GROUPS)[number];
export type View = (typeof VIEWS)[number];
export type ExploreState = { measure: Measure; group: Group; view: View };

/** Which side of each measure is the bad one: the ranking puts it first. */
export const WORSE: Record<Measure, 'high' | 'low'> = {
  hours: 'high',
  count: 'high',
  mttr: 'high',
  mtbf: 'low',
  bd: 'high',
  pm: 'high',
};

/** One group member's figure as the engine printed it; `weight` is its breakdown hours, to rank Fix-first cards. */
export type RankItem = {
  name: string;
  value: number;
  shown: string;
  weight: number;
  chip?: EntityChipProps;
};
/** A measure across a group's members, with the plant figure where the engine printed one (never for a sum). */
export type Ranking = { items: RankItem[]; plant: { value: number; shown: string } | null };
/** A measure by month for each member: the engine's month columns, a dash a month with nothing in it. */
export type GridRow = {
  name: string;
  chip?: EntityChipProps;
  cells: { value: number | null; shown: string }[];
};
export type Grid = { months: string[]; rows: GridRow[] };

export type Combo = `${Group}.${Measure}`;
export const combo = (group: Group, measure: Measure): Combo => `${group}.${measure}`;

/** What the engine's pages hold for the chart: every drawable combination, by view. */
export type Explore = {
  rank: Partial<Record<Combo, Ranking>>;
  month: Partial<Record<Combo, Grid>>;
};

/** True when the pages can draw this state. */
export const drawable = (explore: Explore, s: ExploreState): boolean =>
  (s.view === 'rank' ? explore.rank : explore.month)[combo(s.group, s.measure)] !== undefined;

/** The states to try for `wanted`, nearest first, in one view: the kept switch stays, the others move. */
function nearIn(wanted: ExploreState, view: View, kept: keyof ExploreState): ExploreState[] {
  if (kept === 'group') return MEASURES.map((measure) => ({ ...wanted, view, measure }));
  if (kept === 'measure') return GROUPS.map((group) => ({ ...wanted, view, group }));
  return [wanted.measure, ...MEASURES].flatMap((measure) =>
    [wanted.group, ...GROUPS].map((group) => ({ view, measure, group })),
  );
}

/**
 * The state nearest to `wanted` that can be drawn, keeping the switch the reader just pressed (`kept`): first the
 * other switch moves to its first drawable choice, then the view falls back to the ranking, then anything drawable.
 * Null only when the pages hold nothing at all.
 */
export function settle(
  explore: Explore,
  wanted: ExploreState,
  kept: keyof ExploreState = 'measure',
): ExploreState | null {
  if (drawable(explore, wanted)) return wanted;
  const views: View[] = [wanted.view, ...VIEWS.filter((v) => v !== wanted.view)];
  const anything = MEASURES.flatMap((measure) =>
    GROUPS.flatMap((group) => VIEWS.map((view) => ({ measure, group, view }))),
  );
  const tries = [...views.flatMap((view) => nearIn(wanted, view, kept)), ...anything];
  return tries.find((s) => drawable(explore, s)) ?? null;
}

/** The state after one press: the pressed switch takes its value and the others settle around it. */
export function choose(
  explore: Explore,
  state: ExploreState,
  change: Partial<ExploreState>,
): ExploreState {
  const kept = (Object.keys(change)[0] as keyof ExploreState | undefined) ?? 'measure';
  return settle(explore, { ...state, ...change }, kept) ?? state;
}

/** The screens that fold into the explorer, and the switches each opens with (ADR 0072: routes keep their switches). */
export const PRESETS = {
  'mttr-mtbf': { measure: 'mttr', group: 'cell', view: 'rank' },
  'bd-pm': { measure: 'bd', group: 'cell', view: 'rank' },
  'category-cell': { measure: 'hours', group: 'category', view: 'rank' },
  'shift-kpis': { measure: 'hours', group: 'shift', view: 'rank' },
} as const satisfies Record<string, ExploreState>;
export type Preset = keyof typeof PRESETS;

/** The URL's parameters for the switches: `measure`, `by` and `view`. */
export const PARAMS = { measure: 'measure', group: 'by', view: 'view' } as const;

const pick = <T extends string>(all: readonly T[], value: string | null): T | undefined =>
  all.find((one) => one === value);

/** The switches a URL asks for, over the preset: an unknown or missing value keeps the preset's. */
export function fromSearch(search: string, preset: ExploreState): ExploreState {
  const params = new URLSearchParams(search);
  return {
    measure: pick(MEASURES, params.get(PARAMS.measure)) ?? preset.measure,
    group: pick(GROUPS, params.get(PARAMS.group)) ?? preset.group,
    view: pick(VIEWS, params.get(PARAMS.view)) ?? preset.view,
  };
}

/** The query with the switches written in; every other parameter stays as it was. */
export function searchFor(search: string, state: ExploreState): string {
  const params = new URLSearchParams(search);
  params.set(PARAMS.measure, state.measure);
  params.set(PARAMS.group, state.group);
  params.set(PARAMS.view, state.view);
  return `?${params.toString()}`;
}

/** The ranking worst first; ties keep the engine's order. */
export const worstFirst = (items: readonly RankItem[], measure: Measure): RankItem[] =>
  [...items].sort((a, b) => (WORSE[measure] === 'high' ? b.value - a.value : a.value - b.value));
