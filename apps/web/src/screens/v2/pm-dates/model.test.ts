import { describe, expect, it } from 'vitest';
import type { ActorContext } from '@uptimo/domain';
import {
  countsOf,
  CARDS,
  cardRowsOf,
  figuresOf,
  loadMatrix,
  firstView,
  headlineOf,
  movesFor,
  needsMe,
  rowsOf,
  type Scope,
} from './model.js';
import { pmDate, SAMPLE, TODAY } from './sample.js';

const who = (role: ActorContext['role'], cell: string | null = null): ActorContext => ({
  role,
  loginId: 'l',
  personId: 'p',
  shared: false,
  cell,
});
const scope = (actor: ActorContext): Scope => ({ actor, today: TODAY, noticeDays: 15 });

describe('who may press what (ADR 0095 point 11)', () => {
  const asked = pmDate({});
  const agreed = pmDate({ state: 'confirmed', stage: 'confirmed' });
  it('production agrees or names another day; it never locks', () => {
    expect(movesFor(asked, who('supervisor'), TODAY)).toEqual(['confirm', 'propose-date']);
    expect(movesFor(agreed, who('supervisor'), TODAY)).toEqual(['propose-date']);
  });
  it('a cell phone answers only for its own cell', () => {
    expect(movesFor(asked, who('supervisor', 'Cell B'), TODAY)).toEqual([]);
    expect(movesFor(asked, who('supervisor', 'Cell A'), TODAY)).toContain('confirm');
  });
  it('maintenance locks an agreed date, puts people on it, moves or cancels it', () => {
    expect(movesFor(agreed, who('head'), TODAY)).toEqual([
      'lock',
      'people',
      'move',
      'start',
      'cancel',
    ]);
    // The maintenance head may confirm a date too (Bhaven PM12, ADR 0276 rule 7).
    expect(movesFor(asked, who('head'), TODAY)).toEqual(['confirm', 'move', 'cancel']);
  });
  it('a technician only starts, and not long before the day', () => {
    const far = pmDate({ state: 'locked', stage: 'locked', plannedOn: '2027-01-30' });
    expect(movesFor(far, who('technician'), TODAY)).toEqual([]);
    expect(
      movesFor(pmDate({ state: 'locked', stage: 'locked' }), who('technician'), TODAY),
    ).toEqual(['start']);
  });
  it('a date with its job open, or closed, has no moves', () => {
    expect(movesFor(SAMPLE.items[3]!, who('admin'), TODAY)).toEqual([]);
    expect(movesFor(SAMPLE.items[2]!, who('admin'), TODAY)).toEqual([]);
  });
});

describe('a PM type production is not asked about (ADR 0278)', () => {
  const date = pmDate({ state: 'locked', stage: 'locked', plannedOn: TODAY, direct: true });
  it('is moved, given people and started; nobody is asked to agree or unlock it', () => {
    expect(movesFor(date, who('head'), TODAY)).toEqual(['people', 'move', 'start', 'cancel']);
    expect(movesFor(date, who('supervisor'), TODAY)).not.toContain('confirm');
    expect(movesFor(date, who('technician'), TODAY)).toEqual(['start']);
  });
});

describe('the lists', () => {
  it('puts each date in one list and counts what needs the login', () => {
    const counts = countsOf(SAMPLE.items, scope(who('supervisor')));
    expect(counts).toMatchObject({ waiting: 1, agreed: 1, running: 1, closed: 1, mine: 1 });
    expect(firstView(counts)).toBe('mine');
    expect(
      rowsOf(SAMPLE.items, 'mine', scope(who('supervisor'))).map((r) => r.machineCode),
    ).toEqual(['VMC-01']);
  });
  it('the head is asked to lock and staff the agreed date', () => {
    expect(needsMe(SAMPLE.items[1]!, scope(who('head')))).toBe(true);
    expect(needsMe(SAMPLE.items[0]!, scope(who('head')))).toBe(false);
  });
  it('the headline leads with what is wrong', () => {
    expect(headlineOf(SAMPLE.items, TODAY, 15)).toEqual({
      soon: 3,
      unanswered: 1,
      noPeople: 1,
      missed: 1,
    });
  });
});

describe('the figures and the load grid', () => {
  const t = (key: string, v?: Record<string, string | number>) =>
    `${key}${v ? JSON.stringify(v) : ''}`;
  it('gives four tiles, number first, each opening exactly its own rows (Bhaven PM2)', () => {
    const tiles = figuresOf(SAMPLE, t);
    expect(tiles.map((f) => f.value)).toEqual(['3', '1', '1', '1']);
    expect(tiles.map((f) => f.link?.href)).toEqual([
      '/analytics/pm-dates?card=soon#pm-list',
      '/analytics/pm-dates?card=unanswered#pm-list',
      '/analytics/pm-dates?card=noPeople#pm-list',
      '/analytics/pm-dates?card=missed#pm-list',
    ]);
    expect(tiles[3]?.status).toBe('bad');
    for (const card of CARDS)
      expect(cardRowsOf(SAMPLE.items, card, TODAY, SAMPLE.noticeDays)).toHaveLength(
        Number(tiles[CARDS.indexOf(card)]?.value),
      );
  });
  it('lays six weeks from this Monday, Monday to Saturday, open dates only', () => {
    const m = loadMatrix(SAMPLE.items, TODAY, t, (d) => d);
    expect(m.rows).toHaveLength(6);
    expect(m.rows[0]?.head).toContain('2026-12-14');
    // Tue 15 (job open), Fri 18 (agreed); the missed date on 1 Dec is closed and outside the grid.
    expect(m.rows[0]?.cells.map((c) => c.text)).toEqual(['–', '1', '–', '–', '1', '–']);
    expect(m.rows[1]?.cells[1]?.text).toBe('1');
    expect(m.rows[1]?.plain).toEqual(['1', '1']);
  });
});
