import { describe, expect, it } from 'vitest';
import type { DashboardItem } from '@uptimo/shared';
import { DEFAULT_DASHBOARDS, GRID_COLUMNS, MIN_SIZE, itemProblem } from '@uptimo/domain/widgets';
import {
  MAX_ROWS,
  addCard,
  moveCard,
  readingOrder,
  removeCard,
  reshapeCard,
  resizeCard,
  scopeCard,
  settle,
} from './layout.js';

const card = (x: number, y: number, w = 3, h = 1): DashboardItem => ({
  widget: 'figure.dashboard.total-breakdowns',
  shape: 'number',
  scope: {},
  x,
  y,
  w,
  h,
});

/** No two cards share a cell, every card is on the grid, and none could move up into free space. */
function assertSettled(items: readonly DashboardItem[]) {
  const taken = new Set<string>();
  for (const item of items) {
    expect(item.x).toBeGreaterThanOrEqual(0);
    expect(item.x + item.w).toBeLessThanOrEqual(GRID_COLUMNS);
    for (let x = item.x; x < item.x + item.w; x += 1)
      for (let y = item.y; y < item.y + item.h; y += 1) {
        expect(taken.has(`${x},${y}`), `two cards at ${x},${y}`).toBe(false);
        taken.add(`${x},${y}`);
      }
  }
  for (const item of items) {
    if (item.y === 0) continue;
    const above = Array.from({ length: item.w }, (_, i) => `${item.x + i},${item.y - 1}`);
    expect(
      above.some((cell) => taken.has(cell)),
      'a card floats with a gap above it',
    ).toBe(true);
  }
}

describe('the dashboard grid layout (ADR 0120)', () => {
  it('leaves a layout that is already settled as it is: the six standard dashboards', () => {
    for (const items of Object.values(DEFAULT_DASHBOARDS)) {
      assertSettled(items ?? []);
      expect(settle(items ?? [])).toEqual(items);
    }
  });

  it('moves a card onto another: the moved card takes the place and the other goes down', () => {
    const moved = moveCard([card(0, 0), card(3, 0), card(0, 1)], 2, { x: 3, y: 0 });
    expect(moved[2]).toMatchObject({ x: 3, y: 0 });
    expect(moved[1]).toMatchObject({ x: 3, y: 1 });
    assertSettled(moved);
  });

  it('keeps a moved card on the grid and closes the gap it left', () => {
    const moved = moveCard([card(0, 0, 6), card(0, 1, 6)], 0, { x: 99, y: 40 });
    expect(moved[0]).toMatchObject({ x: 6, y: 0 });
    expect(moved[1]).toMatchObject({ x: 0, y: 0 });
    assertSettled(moved);
    expect(moveCard([card(0, 0)], 0, { x: -5, y: -5 })[0]).toMatchObject({ x: 0, y: 0 });
  });

  it('resizes within the shape’s smallest size, the grid and the tallest card allowed', () => {
    const items = [card(9, 0), card(0, 1, 12, 1)];
    expect(resizeCard(items, 0, { w: 1, h: 0 })[0]).toMatchObject(MIN_SIZE.number);
    const grown = resizeCard(items, 0, { w: 40, h: 40 });
    expect(grown[0]).toMatchObject({ x: 9, w: 3, h: MAX_ROWS });
    expect(grown[1]!.y).toBe(MAX_ROWS);
    assertSettled(grown);
  });

  it('adds a card in the first free place, at its starting size and with its shape’s own scope', () => {
    const added = addCard([card(0, 0, 6), card(9, 0)], 'figure.a1-bd-pm', 'ranked');
    expect(added[2]).toMatchObject({ shape: 'ranked', w: 6, h: 3, scope: { table: 0, column: 3 } });
    assertSettled(added);
    const small = addCard([card(0, 0, 6), card(9, 0)], 'figure.dashboard.utilities', 'number');
    expect(small[2]).toMatchObject({ x: 6, y: 0 });
    for (const item of added) expect(itemProblem(item, 'head')).toBeNull();
  });

  it('removes a card and lets the ones below come up', () => {
    const left = removeCard([card(0, 0, 12), card(0, 1, 12), card(0, 2, 12)], 1);
    expect(left.map((item) => item.y)).toEqual([0, 1]);
  });

  it('redraws a card as another shape of its widget, grown to that shape’s smallest size', () => {
    const start = addCard([], 'figure.a1-bd-pm', 'number');
    const table = reshapeCard(start, 0, 'table');
    expect(table[0]).toMatchObject({ shape: 'table', scope: { table: 0, rows: 8 } });
    expect(table[0]!.w).toBeGreaterThanOrEqual(MIN_SIZE.table.w);
    expect(table[0]!.h).toBeGreaterThanOrEqual(MIN_SIZE.table.h);
    expect(itemProblem(table[0]!, 'head')).toBeNull();
    // A shape the widget does not have changes nothing.
    expect(reshapeCard(start, 0, 'finding')).toEqual(start);
  });

  it('sets and clears a card’s own filter without touching the others', () => {
    const set = scopeCard([card(0, 0), card(3, 0)], 1, 'years', '2025');
    expect(set[1]!.scope).toEqual({ years: '2025' });
    expect(set[0]!.scope).toEqual({});
    expect(scopeCard(set, 1, 'years', null)[1]!.scope).toEqual({});
  });

  it('reads the cards top to bottom, then left to right', () => {
    expect(readingOrder([card(3, 1), card(0, 1), card(6, 0)])).toEqual([2, 1, 0]);
  });

  it('never leaves two cards on one cell, whatever is moved where', () => {
    let items = [...(DEFAULT_DASHBOARDS.head ?? [])];
    let seed = 7;
    const next = (n: number) => {
      seed = (seed * 1103515245 + 12345) % 2147483648;
      return seed % n;
    };
    for (let step = 0; step < 300; step += 1) {
      const at = next(items.length);
      items =
        step % 3 === 0
          ? resizeCard(items, at, { w: 1 + next(12), h: 1 + next(8) })
          : moveCard(items, at, { x: next(14) - 1, y: next(12) });
      assertSettled(items);
    }
    for (const item of items) expect(itemProblem(item, 'head')).toBeNull();
  });
});
