import { describe, expect, it } from 'vitest';
import type { ActorContext } from '@uptimo/domain';
import {
  countsOf,
  firstView,
  headlineOf,
  movesFor,
  needsMe,
  nextBestDays,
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
    expect(movesFor(asked, who('head'), TODAY)).toEqual(['move', 'cancel']);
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

describe('next-best days', () => {
  it('offers working days with the fewest PMs, nearest the planned day, never a Sunday', () => {
    const busy = ['2026-12-21', '2026-12-23'].map((day, i) =>
      pmDate({ id: `00000000-0000-4000-8000-0000000001${i}0`, machineId: 'x', plannedOn: day }),
    );
    const item = pmDate({});
    const best = nextBestDays(item, [item, ...busy], TODAY);
    expect(best.map((b) => b.day)).toEqual(['2026-12-24', '2026-12-19', '2026-12-25']);
    expect(best.every((b) => new Date(`${b.day}T00:00:00Z`).getUTCDay() !== 0)).toBe(true);
  });
  it('never offers today, the same day, or a day the machine already has a PM', () => {
    const item = pmDate({ plannedOn: '2026-12-16' });
    const other = pmDate({ id: '00000000-0000-4000-8000-000000000099', plannedOn: '2026-12-17' });
    const days = nextBestDays(item, [item, other], TODAY, 20).map((b) => b.day);
    expect(days).not.toContain(TODAY);
    expect(days).not.toContain('2026-12-16');
    expect(days).not.toContain('2026-12-17');
  });
});
