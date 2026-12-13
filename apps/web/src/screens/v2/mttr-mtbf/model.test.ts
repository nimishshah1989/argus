import { describe, expect, it } from 'vitest';
import {
  choose,
  drawable,
  fromSearch,
  PRESETS,
  searchFor,
  settle,
  worstFirst,
  type Explore,
  type RankItem,
} from './model.js';

const item = (name: string, value: number): RankItem => ({
  name,
  value,
  shown: String(value),
  weight: value,
});
const ranking = { items: [item('A', 1), item('B', 3), item('C', 2)], plant: null };
const grid = { months: ['Jan'], rows: [{ name: 'A', cells: [{ value: 1, shown: '1' }] }] };

/** A small explorer: MTTR by cell and category, BD % by cell only, a month grid only for MTTR by cell. */
const explore: Explore = {
  rank: {
    'cell.mttr': ranking,
    'category.mttr': ranking,
    'cell.bd': ranking,
    'shift.hours': ranking,
  },
  month: { 'cell.mttr': grid },
};

describe('the explorer switches (ADR 0072 decision 4)', () => {
  it('draws a state only when a page holds that measure, group and view', () => {
    expect(drawable(explore, { measure: 'mttr', group: 'cell', view: 'rank' })).toBe(true);
    expect(drawable(explore, { measure: 'bd', group: 'category', view: 'rank' })).toBe(false);
    expect(drawable(explore, { measure: 'mttr', group: 'category', view: 'month' })).toBe(false);
  });

  it('keeps the pressed measure and moves the group to one that has it', () => {
    const state = choose(
      explore,
      { measure: 'mttr', group: 'category', view: 'rank' },
      { measure: 'bd' },
    );
    expect(state).toEqual({ measure: 'bd', group: 'cell', view: 'rank' });
  });

  it('keeps the pressed group and moves the measure to one that group has', () => {
    const state = choose(
      explore,
      { measure: 'bd', group: 'cell', view: 'rank' },
      { group: 'shift' },
    );
    expect(state).toEqual({ measure: 'hours', group: 'shift', view: 'rank' });
  });

  it('turns to by month on a combination that has a grid, and settles elsewhere when none does', () => {
    expect(
      choose(explore, { measure: 'mttr', group: 'cell', view: 'rank' }, { view: 'month' }),
    ).toEqual({
      measure: 'mttr',
      group: 'cell',
      view: 'month',
    });
    expect(
      choose(explore, { measure: 'mttr', group: 'category', view: 'rank' }, { view: 'month' }),
    ).toEqual({
      measure: 'mttr',
      group: 'cell',
      view: 'month',
    });
  });

  it('falls back to the ranking when the month view has nothing for the pressed switch', () => {
    expect(settle(explore, { measure: 'bd', group: 'cell', view: 'month' }, 'measure')).toEqual({
      measure: 'bd',
      group: 'cell',
      view: 'rank',
    });
  });

  it('is null only when the pages hold nothing, and a press then changes nothing', () => {
    const empty: Explore = { rank: {}, month: {} };
    expect(settle(empty, PRESETS['mttr-mtbf'])).toBeNull();
    expect(choose(empty, PRESETS['bd-pm'], { group: 'shift' })).toEqual(PRESETS['bd-pm']);
  });

  it('opens each merged screen on its own switches', () => {
    expect(PRESETS).toEqual({
      'mttr-mtbf': { measure: 'mttr', group: 'cell', view: 'rank' },
      'bd-pm': { measure: 'bd', group: 'cell', view: 'rank' },
      'category-cell': { measure: 'hours', group: 'category', view: 'rank' },
      'shift-kpis': { measure: 'hours', group: 'shift', view: 'rank' },
    });
  });

  it('reads the switches from the URL over the preset, ignoring unknown values', () => {
    expect(fromSearch('?screen=a1-bd-pm&measure=mtbf&by=age', PRESETS['bd-pm'])).toEqual({
      measure: 'mtbf',
      group: 'age',
      view: 'rank',
    });
    expect(fromSearch('?measure=oee&by=plant&view=pie', PRESETS['shift-kpis'])).toEqual(
      PRESETS['shift-kpis'],
    );
  });

  it('writes the switches into the URL and keeps every other parameter', () => {
    const search = searchFor('?screen=a3-mttr-mtbf&drawer=cell:Cell%201', {
      measure: 'bd',
      group: 'cell',
      view: 'month',
    });
    const params = new URLSearchParams(search);
    expect(params.get('screen')).toBe('a3-mttr-mtbf');
    expect(params.get('drawer')).toBe('cell:Cell 1');
    expect([params.get('measure'), params.get('by'), params.get('view')]).toEqual([
      'bd',
      'cell',
      'month',
    ]);
  });

  it('ranks worst first: highest for repair time, lowest for time between breakdowns', () => {
    expect(worstFirst(ranking.items, 'mttr').map((i) => i.name)).toEqual(['B', 'C', 'A']);
    expect(worstFirst(ranking.items, 'mtbf').map((i) => i.name)).toEqual(['A', 'C', 'B']);
  });
});
