// ADR 0148: the calendar's truth is the plant's planned PM dates. A machine with a live date is planned by its dates,
// never by its plan's projection; a job a date holds prints once; an ended date prints but frees its day; only a date
// that has not been locked can be dragged.
import { describe, expect, it } from 'vitest';
import {
  pmCalendar,
  type PmCalendarDate,
  type PmCalendarPlan,
  type PmCalendarTicket,
} from '../src/pm-schedule.js';

const range = {
  from: '2026-12-01',
  to: '2026-12-31',
  today: '2026-12-15',
  timeZone: 'Asia/Kolkata',
};

const plan = (n: number, over: Partial<PmCalendarPlan> = {}): PmCalendarPlan => ({
  planId: `p${n}`,
  machineId: `m${n}`,
  machineCode: `VC-${n}`,
  title: `PM ${n}`,
  createdAt: '2026-05-01T00:00:00.000Z',
  lastDoneOn: '2026-11-20',
  intervalDays: 30,
  ...over,
});

const date = (id: string, n: number, over: Partial<PmCalendarDate> = {}): PmCalendarDate => ({
  occurrenceId: id,
  planId: `p${n}`,
  machineId: `m${n}`,
  machineCode: `VC-${n}`,
  title: 'Preventive maintenance (CE-MTN-F-02)',
  plannedOn: '2026-12-21',
  toleranceDays: 2,
  stage: 'proposed',
  ticketId: null,
  ...over,
});

const ticket = (n: number, over: Partial<PmCalendarTicket> = {}): PmCalendarTicket => ({
  ticketId: `t${n}`,
  machineId: `m${n}`,
  machineCode: `VC-${n}`,
  title: `PM due: job ${n}`,
  scheduledOn: '2026-12-22',
  started: false,
  ...over,
});

describe('the calendar reads the planned PM dates (ADR 0148)', () => {
  it('prints a date as itself: its own id, stage, day and tolerance, planned and movable', () => {
    const [item] = pmCalendar([], [], range, [date('o1', 1)]).items;
    expect(item).toEqual({
      occurrenceId: 'o1',
      stage: 'proposed',
      planId: 'p1',
      machineId: 'm1',
      machineCode: 'VC-1',
      title: 'Preventive maintenance (CE-MTN-F-02)',
      dueOn: '2026-12-21',
      scheduledOn: '2026-12-21',
      toleranceDays: 2,
      ticketId: null,
      status: 'planned',
      movable: true,
      crowded: false,
      suggestedOn: null,
    });
  });

  it('prints every date a machine has in the range, not one per machine', () => {
    const items = pmCalendar([], [], range, [
      date('o1', 1, { plannedOn: '2026-12-02', stage: 'done' }),
      date('o2', 1, { plannedOn: '2026-12-30' }),
    ]).items;
    expect(items.map((i) => i.occurrenceId)).toEqual(['o1', 'o2']);
  });

  it('never adds a plan projection for a machine with a live date', () => {
    const items = pmCalendar([plan(1), plan(2)], [], range, [date('o1', 1)]).items;
    expect(items.map((i) => [i.machineCode, i.occurrenceId])).toEqual([
      ['VC-2', null],
      ['VC-1', 'o1'],
    ]);
  });

  it('prints a job its date holds once, as the date, and still prints a job no date holds', () => {
    const items = pmCalendar([], [ticket(1), ticket(2)], range, [
      date('o1', 1, { stage: 'in_progress', ticketId: 't1' }),
    ]).items;
    expect(items.map((i) => [i.machineCode, i.occurrenceId, i.ticketId, i.status])).toEqual([
      ['VC-1', 'o1', 't1', 'open'],
      ['VC-2', null, 't2', 'open'],
    ]);
  });

  it('leaves out a cancelled date', () => {
    expect(pmCalendar([], [], range, [date('o1', 1, { stage: 'cancelled' })]).items).toEqual([]);
  });

  it.each([
    ['proposed', true],
    ['notified', true],
    ['confirmed', true],
    // Bhaven PM10: a locked date with no job drags too; the move unlocks it.
    ['locked', true],
    ['assigned', true],
    ['in_progress', false],
    ['done', false],
    ['missed', false],
  ] as const)('a %s date is movable: %s', (stage, movable) => {
    expect(pmCalendar([], [], range, [date('o1', 1, { stage })]).items[0]!.movable).toBe(movable);
  });

  it('crowds a day only with the PMs still to do: a done or missed date frees its day', () => {
    const items = pmCalendar([], [], range, [
      date('o1', 1, { plannedOn: '2026-12-16' }),
      date('o2', 2, { plannedOn: '2026-12-16', stage: 'missed' }),
      date('o3', 3, { plannedOn: '2026-12-17' }),
      date('o4', 4, { plannedOn: '2026-12-17', stage: 'confirmed' }),
    ]).items;
    expect(items.map((i) => [i.occurrenceId, i.crowded])).toEqual([
      ['o1', false],
      ['o2', false],
      ['o3', true],
      ['o4', true],
    ]);
    // The nearest free working day inside each date's ±2 days, never before today.
    expect(items.find((i) => i.occurrenceId === 'o3')!.suggestedOn).toBe('2026-12-18');
  });

  it('counts a date just outside the range towards the load of a day inside it', () => {
    const items = pmCalendar([], [], { ...range, to: '2026-12-16' }, [
      date('o1', 1, { plannedOn: '2026-12-16' }),
      date('o2', 2, { plannedOn: '2026-12-17' }),
    ]).items;
    expect(items).toHaveLength(1);
    // 17 Dec is taken by a date the range does not show, so the next free day is the 18th.
    const crowded = pmCalendar([], [], { ...range, to: '2026-12-16' }, [
      date('o1', 1, { plannedOn: '2026-12-16' }),
      date('o3', 3, { plannedOn: '2026-12-16' }),
      date('o2', 2, { plannedOn: '2026-12-17' }),
    ]).items;
    expect(crowded.map((i) => i.suggestedOn)).toEqual(['2026-12-18', '2026-12-18']);
  });
});
