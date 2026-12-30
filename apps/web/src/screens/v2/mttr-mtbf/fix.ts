import type { TFunction } from 'i18next';
import { fixFirstBreaches, type Breach, type Peer } from '@uptimo/domain/fix-first';
import { fill } from '../../../i18n/fill.js';
import type { FixCardView } from '../../../ui/v2/fix-first.js';
import {
  combo,
  PARAMS,
  WORSE,
  type Explore,
  type Group,
  type Measure,
  type GridRow,
  type RankItem,
  type Ranking,
} from './model.js';
import { groupedFixed } from '../grouped.js';

/**
 * The explorer's Fix-first cards (ADR 0072 decisions 1 and 6): `fixFirstBreaches` over the peers the page already
 * holds, the cells, categories, age bands and shifts, for repair time, time between breakdowns and BD %. A member
 * breaches when its year figure is at least 2× the plant's, or its latest month is worse than each of the three
 * before it. The trend rule reads complete months only: the month the records stop in is left out unless the records
 * reach its last day (Nimish, 13 Dec 2026). No plant targets exist yet, so no card claims one. Machines are left out: one machine's average over
 * a handful of breakdowns swings too far to rank against a cell, and each machine is lit inside its cell's chart.
 */

const PAGE = '/analytics/breakdowns?screen=a3-mttr-mtbf';
const WATCHED: readonly { group: Group; measure: Measure }[] = [
  { group: 'cell', measure: 'mttr' },
  { group: 'cell', measure: 'mtbf' },
  { group: 'cell', measure: 'bd' },
  { group: 'category', measure: 'mttr' },
  { group: 'category', measure: 'mtbf' },
  { group: 'age', measure: 'mttr' },
  { group: 'age', measure: 'mtbf' },
  { group: 'shift', measure: 'mttr' },
  { group: 'shift', measure: 'mtbf' },
];

/** One breach with where it came from, and what the reader sees of it. */
export type Found = Breach & {
  group: Group;
  measure: Measure;
  item: RankItem;
  month?: string;
  shown: string;
  base: string;
};

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** The month the records stop in, by its three letters (a grid across years adds the year), when the records end before its last day; else null. */
export function partialMonth(asOf: string): string | null {
  const [year, month, day] = asOf.split('-').map(Number) as [number, number, number];
  const lastDay = new Date(Date.UTC(year, month, 0)).getUTCDate();
  return day < lastDay ? (MONTHS[month - 1] ?? null) : null;
}

const fmt = (n: number) => (Math.round(n * 100) / 100).toString();

/** The members whose year figure is at least 2× the plant's. */
function peerBreaches(ranking: Ranking, group: Group, measure: Measure): Found[] {
  const byName = new Map(ranking.items.map((item) => [item.name, item]));
  const peers: Peer[] = ranking.items.map((item) => ({
    id: item.name,
    name: item.name,
    value: item.value,
    weight: item.weight,
  }));
  return fixFirstBreaches(peers, ranking.plant?.value ?? null, {
    worse: WORSE[measure],
    max: peers.length,
  }).map((breach) => ({
    ...breach,
    group,
    measure,
    item: byName.get(breach.id)!,
    shown: byName.get(breach.id)!.shown,
    base: ranking.plant?.shown ?? fmt(breach.baseline),
  }));
}

/**
 * One member's latest complete month against the three before it; null when it holds or has fewer than four complete
 * months. `partial` is the month the records stop part-way through: it is never the latest month.
 */
function trendBreach(
  row: GridRow,
  item: RankItem,
  at: { group: Group; measure: Measure; months: string[]; partial: string | null },
): Found | null {
  let last = row.cells.length - 1;
  while (
    last >= 0 &&
    (row.cells[last]!.value === null || at.months[last]?.slice(0, 3) === at.partial)
  )
    last -= 1;
  if (last < 3) return null;
  const before = row.cells.slice(last - 3, last);
  const [breach] = fixFirstBreaches(
    [
      {
        id: row.name,
        name: row.name,
        value: row.cells[last]!.value,
        history: before.map((c) => c.value),
        weight: item.weight,
      },
    ],
    null,
    { worse: WORSE[at.measure] },
  );
  if (!breach) return null;
  return {
    ...breach,
    group: at.group,
    measure: at.measure,
    item,
    month: at.months[last],
    shown: row.cells[last]!.shown,
    base: before.find((c) => c.value === breach.baseline)?.shown ?? fmt(breach.baseline),
  };
}

/** The breaches of one group and measure: its year figures against the plant's, then its last month against the three before. */
function breachesOf(
  explore: Explore,
  group: Group,
  measure: Measure,
  partial: string | null,
): Found[] {
  const ranking = explore.rank[combo(group, measure)];
  if (!ranking) return [];
  const found = peerBreaches(ranking, group, measure);
  const grid = explore.month[combo(group, measure)];
  for (const row of grid?.rows ?? []) {
    const item = ranking.items.find((i) => i.name === row.name);
    if (!item || found.some((f) => f.id === row.name)) continue;
    const breach = trendBreach(row, item, { group, measure, months: grid!.months, partial });
    if (breach) found.push(breach);
  }
  return found;
}

/**
 * The worst breaches across the watched groups, one per member, biggest breakdown hours first; at most three. `asOf`
 * is the day the records run to: its month counts in the trend rule only when it is complete.
 */
export function breachesIn(explore: Explore, asOf: string): Found[] {
  const partial = partialMonth(asOf);
  const all = WATCHED.flatMap(({ group, measure }) =>
    breachesOf(explore, group, measure, partial),
  ).sort((a, b) => b.weight - a.weight || b.ratio - a.ratio || a.name.localeCompare(b.name));
  const seen = new Set<string>();
  return all
    .filter((f) => {
      const key = `${f.group}:${f.id}`;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    })
    .slice(0, 3);
}

/** Where a card's one action goes: a cell opens in the drawer; any other member opens the explorer on its machines. */
function actionOf(f: Found, t: TFunction): FixCardView['action'] {
  if (f.item.chip?.kind === 'cell')
    return {
      label: fill(t('v2r.ex.fix.openCell'), { name: f.name }),
      href: `${PAGE}&drawer=cell:${encodeURIComponent(f.item.chip.id)}`,
    };
  return {
    label: fill(t('v2r.ex.fix.machines'), { measure: t(`v2r.ex.measure.${f.measure}`) }),
    href: `${PAGE}&${PARAMS.measure}=${f.measure}&${PARAMS.group}=machine&${PARAMS.view}=rank`,
  };
}

/** One breach as a card in the reader's words. */
export function cardOf(f: Found, t: TFunction): FixCardView {
  const measure = t(`v2r.ex.measure.${f.measure}`);
  const unit = (shown: string) =>
    f.measure === 'bd' ? shown : fill(t('v2r.ex.hrs'), { value: shown });
  const values = {
    name: f.name,
    measure,
    month: f.month ?? '',
    base: unit(f.base),
    ratio: (Math.round(f.ratio * 10) / 10).toString(),
    hours: groupedFixed(f.weight, 1),
  };
  return {
    id: `${f.group}:${f.measure}:${f.id}`,
    tag: t(`v2r.ex.fix.tag.${f.measure}`),
    tone: f.measure === 'mtbf' ? 'risk' : 'loss',
    title: fill(t(`v2r.ex.fix.title.${f.measure}.${f.reason}`), values),
    size: unit(f.shown),
    sizeSub: fill(t(`v2r.ex.fix.sub.${f.reason}`), values),
    why: fill(t(`v2r.ex.fix.why.${f.reason}`), values),
    ...(f.item.chip ? { entities: [f.item.chip] } : {}),
    action: actionOf(f, t),
  };
}
