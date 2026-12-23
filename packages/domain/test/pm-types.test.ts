// ADR 0278: a machine's other PM types on the calendar. Each is planned round after round from its own frequency, never
// takes the full PM's day, never hides the full PM, and a type that comes round every few days is only counted.
import { describe, expect, it } from 'vitest';
import { canTickPmCheck } from '../src/pm-checks.js';
import type { ActorContext } from '../src/types.js';
import {
  pmDayChecks,
  pmRounds,
  pmWorkingDayFrom,
  type PmTypedCalendarPlan,
} from '../src/pm-rounds.js';
import { pmCalendar, type PmCalendarDate } from '../src/pm-schedule.js';
import { pmMove, type PmOccurrenceFacts } from '../src/pm-lifecycle.js';

// 15 December 2026 is a Tuesday; the 20th and 27th are Sundays.
const range = {
  from: '2026-12-01',
  to: '2026-12-31',
  today: '2026-12-15',
  timeZone: 'Asia/Kolkata',
};

const typed = (over: Partial<PmTypedCalendarPlan> = {}): PmTypedCalendarPlan => ({
  planId: 'w1',
  machineId: 'm1',
  machineCode: 'VC-1',
  title: 'Weekly check',
  createdAt: '2026-05-01T00:00:00.000Z',
  lastDoneOn: '2026-12-10',
  intervalDays: 7,
  typeId: 't1',
  doneBy: 'maintenance',
  askProduction: false,
  ...over,
});

const date = (over: Partial<PmCalendarDate> = {}): PmCalendarDate => ({
  occurrenceId: 'd1',
  planId: 'w1',
  machineId: 'm1',
  machineCode: 'VC-1',
  title: 'Weekly check',
  plannedOn: '2026-12-17',
  toleranceDays: 2,
  stage: 'proposed',
  ticketId: null,
  typeName: 'Weekly check',
  ...over,
});

const days = (items: ReadonlyArray<{ scheduledOn: string }>) => items.map((i) => i.scheduledOn);

describe('the days a type comes round', () => {
  it('moves a Sunday to the Monday and does not drift because of it', () => {
    expect(pmWorkingDayFrom('2026-12-20')).toBe('2026-12-21');
    expect(pmRounds('2026-12-20', 7, range)).toEqual(['2026-12-21', '2026-12-28']);
  });

  it('starts from today when the first round is already late', () => {
    expect(pmRounds('2026-12-01', 7, range)).toEqual(['2026-12-15', '2026-12-22', '2026-12-29']);
  });
});

describe('the calendar', () => {
  it('goes on from the stored date and prints that date once', () => {
    const { items } = pmCalendar([], [], { ...range, typed: [typed()] }, [date()]);
    expect(days(items)).toEqual(['2026-12-17', '2026-12-24', '2026-12-31']);
    expect(items.map((i) => i.occurrenceId)).toEqual(['d1', null, null]);
    expect(items.every((i) => i.typeName === 'Weekly check')).toBe(true);
  });

  it('leaves the full PM’s own next due in place, and never crowds its day', () => {
    const full = { ...typed(), planId: 'full', title: 'Preventive maintenance', intervalDays: 182 };
    const plans = [{ ...full, lastDoneOn: '2026-06-18' }];
    const alone = pmCalendar(plans, [], range, []);
    const beside = pmCalendar(plans, [], { ...range, typed: [typed()] }, [date()]);
    expect(beside.items.filter((i) => !i.typeName)).toEqual(alone.items);
    expect(alone.items).toHaveLength(1);
    expect(beside.items.some((i) => i.crowded)).toBe(false);
  });

  it('counts a check per day and type, and lists none of them', () => {
    const daily = (n: number) =>
      typed({ planId: `d${n}`, machineId: `m${n}`, intervalDays: 1, lastDoneOn: '2026-12-14' });
    const plans = [daily(1), daily(2)];
    const week = { ...range, from: '2026-12-15', to: '2026-12-21' };
    expect(pmCalendar([], [], { ...week, typed: plans }, []).items).toEqual([]);
    const checks = pmDayChecks(plans, week);
    expect(checks.map((c) => c.day)).toEqual([
      '2026-12-15',
      '2026-12-16',
      '2026-12-17',
      '2026-12-18',
      '2026-12-19',
      '2026-12-21',
    ]);
    expect(checks.every((c) => c.machines === 2 && c.name === 'Weekly check')).toBe(true);
    // A type the operator does is a check however seldom it comes round.
    expect(pmDayChecks([typed({ doneBy: 'operator' })], week)).toHaveLength(1);
  });
});

describe('checks looked back on', () => {
  const daily = typed({
    intervalDays: 1,
    doneBy: 'operator',
    createdAt: '2026-12-13T06:00:00Z',
    lastDoneOn: '2026-12-14',
  });
  const seen = { from: '2026-12-13', to: '2026-12-17', today: '2026-12-16', timeZone: 'UTC' };

  it('counts what was to do and what was done up to today, and only the rounds after it', () => {
    const ticks = () => ({ days: ['2026-12-14'], notOk: ['2026-12-14'] });
    expect(pmDayChecks([daily], seen, ticks)).toMatchObject([
      { day: '2026-12-14', machines: 1, done: 1, notOk: 1 },
      { day: '2026-12-15', machines: 1, done: 0, notOk: 0 },
      { day: '2026-12-16', machines: 1, done: 0, notOk: 0 },
      { day: '2026-12-17', machines: 1 },
    ]);
  });

  it('leaves out the days between two rounds, and counts a day off only when it was done', () => {
    const weekly = typed({ ...daily, intervalDays: 7, createdAt: '2026-12-01T06:00:00Z' });
    const ticks = () => ({ days: ['2026-12-13'], notOk: [] });
    expect(pmDayChecks([weekly], seen, ticks)).toMatchObject([
      { day: '2026-12-13', machines: 1, done: 1 },
    ]);
  });
});

describe('who ticks a check', () => {
  const operator = { role: 'operator', cell: 'Cell 1' } as ActorContext;

  it('is the operator in their own cell, and maintenance for its own checks', () => {
    expect(canTickPmCheck(operator, 'operator', 'Cell 1')).toBe(true);
    expect(canTickPmCheck(operator, 'operator', 'Cell 2')).toBe(false);
    expect(canTickPmCheck(operator, 'maintenance', 'Cell 1')).toBe(false);
    expect(canTickPmCheck({ role: 'technician' } as ActorContext, 'maintenance', null)).toBe(true);
    expect(canTickPmCheck({ role: 'plant_head' } as ActorContext, 'maintenance', null)).toBe(false);
  });
});

describe('a type that does not ask production', () => {
  const now = new Date('2026-12-15T06:00:00Z');
  const agreed: PmOccurrenceFacts = {
    state: 'locked',
    plannedOn: '2026-12-15',
    notifiedAt: null,
    confirmedAt: now,
    confirmedByPersonId: null,
    lockedAt: now,
    doneOn: null,
    ticketId: null,
  };
  const input = {
    today: '2026-12-15',
    now,
    noticeDays: 15,
    toleranceDays: 2,
    actorPersonId: 'person-1',
    newDate: '2026-12-17',
  };

  it('stays agreed when it moves to another day', () => {
    const moved = pmMove(agreed, 'move', { ...input, direct: true });
    expect(moved).toEqual({ ok: true, next: { ...agreed, plannedOn: '2026-12-17' } });
  });

  it('is asked again when the type does ask', () => {
    const moved = pmMove(agreed, 'move', input);
    expect(moved.ok && moved.next.state).toBe('proposed');
  });
});
