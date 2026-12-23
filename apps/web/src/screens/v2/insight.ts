import { fill } from '../../i18n/fill.js';
import type { Meaning, TakeawayData, TakeawayTone } from '../../ui/v2/takeaway.js';

export type Item = { name: string; value: number; shown: string };
type Say = (key: string) => string;

/** The tone's word, from the catalogue (`insight.tag.*`), so colour never stands alone. */
export const tagOf = (tone: TakeawayTone, t: Say) => t(`insight.tag.${tone}`);

/**
 * The generic "X is N× the others" takeaway: the item furthest from its peers (the biggest when `worse` is 'high', the
 * smallest when 'low'), set against the average of the rest. N is printed to one place. With fewer than two items, or an
 * average of 0, or the outlier under `min`× the others, nothing stands out: the line is marked `quiet` and not drawn,
 * since a line that says nothing only pushes the figures down (23 Dec).
 * Standing out from peers is a fact, not a breach, so the line is neutral too (ADR 0072, UX-RULES rule 60 as amended):
 * a tone is earned only by missing a target (`targetTakeaway`) or a change against the last period (`changeTakeaway`).
 * With `measure` (the column's own heading) the line opens with it and puts the value beside the name it belongs to, so
 * the figure cannot be read as the average (Nimish, 23 Dec).
 */
export function outlierTakeaway(
  items: Item[],
  t: Say,
  {
    worse = 'high',
    min = 1.5,
    measure,
  }: { worse?: 'high' | 'low'; min?: number; measure?: string } = {},
): TakeawayData {
  const none: TakeawayData = {
    text: t('insight.none'),
    tone: 'neutral',
    tag: tagOf('neutral', t),
    quiet: true,
  };
  if (items.length < 2) return none;
  const top = items.reduce((a, b) =>
    (worse === 'high' ? b.value > a.value : b.value < a.value) ? b : a,
  );
  const rest = items.filter((i) => i !== top);
  const avg = rest.reduce((sum, i) => sum + i.value, 0) / rest.length;
  const n = worse === 'high' ? top.value / avg : avg / top.value;
  if (!Number.isFinite(n) || n < min) return none;
  return {
    text: fill(t(measure === undefined ? 'insight.outlier' : 'insight.outlier.measure'), {
      name: top.name,
      n: n.toFixed(1),
      value: top.shown,
      measure: measure ?? '',
    }),
    tone: 'neutral',
    tag: tagOf('neutral', t),
    outlier: top.name,
  };
}

/** A target as a takeaway reads it: the value and how the screen prints it. */
export type Target = { value: number; shown: string };

/**
 * The target line (ADR 0026 §4). An item meets the target when it is on the good side or equal. All meet: gain, "All N
 * meet T". None: loss, "None of the N meet T". Exactly one meets of three or more: loss, "Only X meets T". Otherwise: risk,
 * "K of N miss T; worst is W (shown)", W the item furthest on the bad side. No items: null.
 */
export function targetTakeaway(
  items: Item[],
  target: Target,
  t: Say,
  { worse = 'high' }: { worse?: 'high' | 'low' } = {},
): TakeawayData | null {
  if (items.length === 0) return null;
  const meets = (i: Item) => (worse === 'high' ? i.value <= target.value : i.value >= target.value);
  const hit = items.filter(meets);
  const miss = items.filter((i) => !meets(i));
  const total = items.length;
  const say = (key: string, tone: TakeawayTone, vars: Record<string, string | number>) => ({
    text: fill(t(key), { total, target: target.shown, ...vars }),
    tone,
    tag: tagOf(tone, t),
  });
  if (miss.length === 0) return say('insight.target.all', 'gain', {});
  if (hit.length === 0) return say('insight.target.none', 'loss', {});
  if (hit.length === 1 && total >= 3)
    return say('insight.target.only', 'loss', { name: hit[0]!.name });
  const worst = miss.reduce((a, b) =>
    (worse === 'high' ? b.value > a.value : b.value < a.value) ? b : a,
  );
  return say('insight.target.miss', 'risk', {
    k: miss.length,
    name: worst.name,
    value: worst.shown,
  });
}

/**
 * The concentration line: with six or more items (N counts every item; the total sums only positive values), the fewest largest
 * items that make up at least half the total, when they are no more than a third of the items: "K of N make up P%
 * of the total" (P rounded to a whole percent), neutral, a fact and not a breach (ADR 0072). Otherwise null.
 */
export function concentrationTakeaway(
  items: Item[],
  t: Say,
  measure?: string,
): TakeawayData | null {
  const n = items.length;
  const values = items
    .map((i) => i.value)
    .filter((v) => v > 0)
    .sort((a, b) => b - a);
  const total = values.reduce((a, b) => a + b, 0);
  if (n < 6 || total <= 0) return null;
  let k = 0;
  let sum = 0;
  while (sum * 2 < total) sum += values[k++]!;
  if (k * 3 > n) return null;
  return {
    text: fill(
      t(measure === undefined ? 'insight.concentration' : 'insight.concentration.measure'),
      {
        k,
        n,
        pct: Math.round((sum / total) * 100),
        measure: measure ?? '',
      },
    ),
    tone: 'neutral',
    tag: tagOf('neutral', t),
  };
}

/**
 * The change line against an earlier period: the change in whole percent of `before`. Up when high is worse (or down when
 * low is worse): loss; the other way: gain; rounds to 0: neutral "No change on P". The delta is signed "+10%" / "−12%"
 * (U+2212 minus). `before` 0 or not finite: null.
 */
export function changeTakeaway(
  change: { now: number; before: number; period: string },
  t: Say,
  { worse = 'high' }: { worse?: 'high' | 'low' } = {},
): TakeawayData | null {
  const pct = Math.round(((change.now - change.before) / Math.abs(change.before)) * 100);
  if (!Number.isFinite(pct) || !Number.isFinite(change.before) || change.before === 0) return null;
  if (pct === 0)
    return {
      text: fill(t('insight.change.flat'), { period: change.period }),
      tone: 'neutral',
      tag: tagOf('neutral', t),
    };
  const tone = pct > 0 === (worse === 'high') ? 'loss' : 'gain';
  const delta = `${pct > 0 ? '+' : '\u2212'}${Math.abs(pct)}%`;
  return {
    text: fill(t('insight.change'), { delta, period: change.period }),
    tone,
    tag: tagOf(tone, t),
  };
}

/**
 * The one line a section opens with, picked from what its measure means, first that applies: target, change,
 * concentration (additive measures where high is worse), outlier. Never null: `outlierTakeaway` says when nothing stands out.
 */
export function takeawayFor(
  items: Item[],
  meaning: Meaning,
  t: Say,
  measure?: string,
): TakeawayData {
  const { worse, target, change, additive } = meaning;
  return (
    (target && targetTakeaway(items, target, t, { worse })) ||
    (change && changeTakeaway(change, t, { worse })) ||
    (additive && worse === 'high' ? concentrationTakeaway(items, t, measure) : null) ||
    outlierTakeaway(items, t, { worse, measure })
  );
}

/** A figure tile as the coverage test finds it in a model: a KpiData (has `delta`) or a FigureData (has `sub`). */
export type TileLike = {
  id: string;
  label: string;
  value: string;
  delta?: { text: string };
  sub?: string;
  yardstick?: string;
};

/** A tile has a yardstick when its delta says something or it names one (not blank). */
export function hasYardstick(tile: TileLike): boolean {
  return Boolean(tile.delta?.text.trim() || tile.yardstick?.trim());
}

/**
 * Every figure tile anywhere in a model: an object with string `id`, `label` and `value` and a `delta` or `sub` key. A
 * tile's own fields are not searched further; arrays and nested objects are; each object is visited once.
 */
export function tilesIn(model: unknown): TileLike[] {
  const seen = new Set<object>();
  const found: TileLike[] = [];
  const walk = (node: unknown) => {
    if (typeof node !== 'object' || node === null || seen.has(node)) return;
    seen.add(node);
    const o = node as Record<string, unknown>;
    if (
      typeof o.id === 'string' &&
      typeof o.label === 'string' &&
      typeof o.value === 'string' &&
      ('delta' in o || 'sub' in o)
    ) {
      found.push(o as TileLike);
      return;
    }
    Object.values(o).forEach(walk);
  };
  walk(model);
  return found;
}

/** One table row as `printedTakeaway` reads it: its cells, each with the text printed and the value it sorts by. */
export type PrintedRow = { text: string; sort: number | string }[];

/**
 * The takeaway of an engine or printed table with a declared measure (ticket 620): each row is an item named by its
 * first cell's text, valued by the measure cell's `sort` and shown as its `text`; rows whose value is not a finite number
 * are left out. Then `takeawayFor`. No meaning, or no row left: null.
 */
export function printedTakeaway(
  table: { rows: PrintedRow[]; meaning?: Meaning & { column: number } },
  t: Say,
): TakeawayData | null {
  const { rows, meaning } = table;
  if (!meaning) return null;
  const items: Item[] = [];
  for (const row of rows) {
    const value = row[meaning.column]?.sort;
    if (typeof value === 'number' && Number.isFinite(value))
      items.push({ name: row[0]?.text ?? '', value, shown: row[meaning.column]?.text ?? '' });
  }
  return items.length ? takeawayFor(items, meaning, t) : null;
}
