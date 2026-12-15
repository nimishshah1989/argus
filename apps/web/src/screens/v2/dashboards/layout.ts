import type { DashboardItem } from '@uptimo/shared';
import {
  GRID_COLUMNS,
  MIN_SIZE,
  START_SIZE,
  widgetOf,
  type GridSize,
  type WidgetKind,
} from '@uptimo/domain/widgets';

/**
 * Where cards sit on the dashboard's grid of `GRID_COLUMNS` columns (ADR 0120). Pure: every move answers a new list
 * in which no two cards overlap and none floats with a gap above it, so what is saved is always what is drawn.
 */

/** The tallest a card may be made, in rows: past this it is a page, not a card. */
export const MAX_ROWS = 8;

type Box = Pick<DashboardItem, 'x' | 'y' | 'w' | 'h'>;

const overlap = (a: Box, b: Box): boolean =>
  a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

const clamp = (value: number, low: number, high: number): number =>
  Math.min(Math.max(Math.round(value), low), Math.max(low, high));

/**
 * Settles the cards: in reading order (the card at `first` wins a tie, so a card dropped on another takes its place),
 * each moves down until it overlaps nothing above it, then up as far as it can go. The answer keeps the given order.
 */
export function settle(items: readonly DashboardItem[], first = -1): DashboardItem[] {
  const order = items
    .map((_, at) => at)
    .sort((a, b) => {
      const one = items[a]!;
      const other = items[b]!;
      return one.y - other.y || Number(b === first) - Number(a === first) || one.x - other.x;
    });
  const placed: DashboardItem[] = [];
  const out = [...items];
  for (const at of order) {
    let next = { ...items[at]! };
    while (placed.some((other) => overlap(next, other))) next = { ...next, y: next.y + 1 };
    while (next.y > 0 && !placed.some((other) => overlap({ ...next, y: next.y - 1 }, other)))
      next = { ...next, y: next.y - 1 };
    placed.push(next);
    out[at] = next;
  }
  return out;
}

/** Moves one card to a cell; it stays on the grid, and the cards it lands on move down. */
export function moveCard(
  items: readonly DashboardItem[],
  at: number,
  to: { x: number; y: number },
): DashboardItem[] {
  const card = items[at];
  if (!card) return [...items];
  const moved = { ...card, x: clamp(to.x, 0, GRID_COLUMNS - card.w), y: clamp(to.y, 0, 999) };
  return settle(
    items.map((each, index) => (index === at ? moved : each)),
    at,
  );
}

/** The smallest size a card of this shape may take. */
export const leastOf = (shape: string): GridSize => MIN_SIZE[shape as WidgetKind] ?? { w: 3, h: 1 };

/** Resizes one card: never under its shape's smallest size, never off the grid, never taller than `MAX_ROWS`. */
export function resizeCard(
  items: readonly DashboardItem[],
  at: number,
  size: GridSize,
): DashboardItem[] {
  const card = items[at];
  if (!card) return [...items];
  const least = leastOf(card.shape);
  const sized = {
    ...card,
    w: clamp(size.w, least.w, GRID_COLUMNS - card.x),
    h: clamp(size.h, least.h, MAX_ROWS),
  };
  return settle(
    items.map((each, index) => (index === at ? sized : each)),
    at,
  );
}

/** The first free place a card of this size fits, reading left to right and down. */
function firstFree(items: readonly DashboardItem[], size: GridSize): { x: number; y: number } {
  const bottom = Math.max(0, ...items.map((each) => each.y + each.h));
  for (let y = 0; y <= bottom; y += 1)
    for (let x = 0; x + size.w <= GRID_COLUMNS; x += 1)
      if (!items.some((other) => overlap({ x, y, ...size }, other))) return { x, y };
  return { x: 0, y: bottom };
}

/** Adds a widget drawn as `shape`, at its starting size and with the scope the catalogue gives that shape. */
export function addCard(
  items: readonly DashboardItem[],
  widget: string,
  shape: WidgetKind,
): DashboardItem[] {
  const size = START_SIZE[shape];
  const scope = widgetOf(widget)?.shapes.find((each) => each.kind === shape)?.scope ?? {};
  const card: DashboardItem = {
    widget,
    shape,
    scope: { ...scope },
    ...size,
    ...firstFree(items, size),
  };
  return settle([...items, card]);
}

export const removeCard = (items: readonly DashboardItem[], at: number): DashboardItem[] =>
  settle(items.filter((_, index) => index !== at));

/**
 * Redraws one card as another of its widget's shapes: the new shape's own scope, and its size grown to that shape's
 * smallest where it was smaller.
 */
export function reshapeCard(
  items: readonly DashboardItem[],
  at: number,
  shape: WidgetKind,
): DashboardItem[] {
  const card = items[at];
  const found = card && widgetOf(card.widget)?.shapes.find((each) => each.kind === shape);
  if (!card || !found) return [...items];
  const least = MIN_SIZE[shape];
  const w = Math.max(card.w, least.w);
  const next = {
    ...card,
    shape,
    scope: { ...found.scope },
    w,
    h: Math.max(card.h, least.h),
    x: Math.min(card.x, GRID_COLUMNS - w),
  };
  return settle(
    items.map((each, index) => (index === at ? next : each)),
    at,
  );
}

/** Sets or clears one part of a card's own filter. */
export function scopeCard(
  items: readonly DashboardItem[],
  at: number,
  key: string,
  value: string | number | null,
): DashboardItem[] {
  return items.map((each, index) => {
    if (index !== at) return each;
    const scope = { ...each.scope };
    if (value === null || value === '') delete scope[key];
    else scope[key] = value;
    return { ...each, scope };
  });
}

/** The cards in reading order, for a phone's single column and for the keyboard. */
export const readingOrder = (items: readonly DashboardItem[]): number[] =>
  items.map((_, at) => at).sort((a, b) => items[a]!.y - items[b]!.y || items[a]!.x - items[b]!.x);
