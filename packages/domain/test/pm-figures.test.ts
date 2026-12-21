// ADR 0098: the PM figures read from the planned dates, as pure arithmetic. Today is 1 June 2027 throughout.
import { describe, expect, it } from 'vitest';
import { canReadPmFigures } from '../src/pm-lifecycle.js';
import {
  AFTER_PM_DAYS,
  pmBreakdownsAfter,
  pmDateOutcome,
  pmOnTime,
  pmOverdueList,
  type PmFigureBreakdown,
  type PmFigureDate,
} from '../src/pm-figures.js';
import type { ActorContext } from '../src/types.js';

const TODAY = '2027-06-01';

let seq = 0;
function date(over: Partial<PmFigureDate>): PmFigureDate {
  seq += 1;
  return {
    id: `date-${String(seq).padStart(3, '0')}`,
    machineId: 'machine-1',
    plannedOn: '2027-05-10',
    state: 'proposed',
    doneOn: null,
    hasJob: false,
    toleranceDays: 3,
    ...over,
  };
}
const done = (plannedOn: string, doneOn: string, over: Partial<PmFigureDate> = {}) =>
  date({ plannedOn, doneOn, state: 'done', ...over });

describe('pmDateOutcome: one date against its tolerance', () => {
  it('done inside the tolerance is on time, both ends included', () => {
    expect(pmDateOutcome(done('2027-05-10', '2027-05-10'), TODAY)).toBe('onTime');
    expect(pmDateOutcome(done('2027-05-10', '2027-05-13'), TODAY)).toBe('onTime');
    expect(pmDateOutcome(done('2027-05-10', '2027-05-07'), TODAY)).toBe('onTime');
  });

  it('done outside the tolerance is late or early', () => {
    expect(pmDateOutcome(done('2027-05-10', '2027-05-14'), TODAY)).toBe('late');
    expect(pmDateOutcome(done('2027-05-10', '2027-05-06'), TODAY)).toBe('early');
  });

  it('missed and cancelled are what the date says', () => {
    expect(pmDateOutcome(date({ state: 'missed' }), TODAY)).toBe('missed');
    expect(pmDateOutcome(date({ state: 'cancelled' }), TODAY)).toBe('cancelled');
  });

  it('an open date is open until its tolerance has passed, then past tolerance', () => {
    // 29 May plus 3 days is today: still inside. 28 May plus 3 is yesterday.
    expect(pmDateOutcome(date({ plannedOn: '2027-05-29', state: 'confirmed' }), TODAY)).toBe(
      'open',
    );
    expect(pmDateOutcome(date({ plannedOn: '2027-05-28', state: 'locked' }), TODAY)).toBe(
      'pastTolerance',
    );
    expect(pmDateOutcome(date({ plannedOn: '2027-07-01' }), TODAY)).toBe('open');
  });
});

describe('pmOnTime', () => {
  it('counts every outcome and takes on time out of the decided dates', () => {
    const figure = pmOnTime(
      [
        done('2027-05-10', '2027-05-11'),
        done('2027-05-11', '2027-05-11'),
        done('2027-05-12', '2027-05-20'),
        done('2027-05-20', '2027-05-10'),
        date({ state: 'missed' }),
        date({ plannedOn: '2027-05-20', state: 'locked', hasJob: true }),
        date({ plannedOn: '2027-05-31', state: 'notified' }),
        date({ plannedOn: '2027-06-20' }),
        date({ state: 'cancelled' }),
      ],
      TODAY,
    );
    // 2 on time out of 6 decided: 2 on time, 1 late, 1 early, 1 missed, 1 past tolerance.
    expect(figure).toEqual({
      onTime: 2,
      early: 1,
      late: 1,
      missed: 1,
      pastTolerance: 1,
      open: 2,
      cancelled: 1,
      pct: 33.3,
    });
  });

  it('has no percentage when nothing is done and nothing is missed: null, not 0 or 100', () => {
    expect(pmOnTime([], TODAY).pct).toBeNull();
    const undecided = pmOnTime(
      [date({ plannedOn: '2027-06-20' }), date({ state: 'cancelled' })],
      TODAY,
    );
    expect(undecided).toMatchObject({ open: 1, cancelled: 1, pct: null });
  });

  it('is 0 when everything decided was missed and 100 when all were on time', () => {
    expect(pmOnTime([date({ state: 'missed' })], TODAY).pct).toBe(0);
    expect(pmOnTime([done('2027-05-10', '2027-05-10')], TODAY).pct).toBe(100);
  });
});

describe('pmOverdueList', () => {
  it('lists the open dates planned before today, oldest first, with how late each is', () => {
    const list = pmOverdueList(
      [
        date({ id: 'c', plannedOn: '2027-05-31', state: 'confirmed' }),
        date({ id: 'a', plannedOn: '2027-05-20', state: 'locked', hasJob: true }),
        date({ id: 'b', plannedOn: '2027-05-20', state: 'proposed' }),
        date({ id: 'today', plannedOn: TODAY, state: 'confirmed' }),
        date({ id: 'ahead', plannedOn: '2027-06-10' }),
        date({ id: 'missed', state: 'missed' }),
        date({ id: 'cancelled', state: 'cancelled' }),
        done('2027-05-10', '2027-05-10'),
      ],
      TODAY,
    );
    expect(list.map((row) => [row.id, row.daysOverdue, row.pastTolerance, row.inProgress])).toEqual(
      [
        ['a', 12, true, true],
        ['b', 12, true, false],
        ['c', 1, false, false],
      ],
    );
  });
});

describe('pmBreakdownsAfter', () => {
  const breakdown = (
    ref: string,
    reportedOn: string,
    machineId = 'machine-1',
  ): PmFigureBreakdown => ({ ticketId: `ticket-${ref}`, ref, machineId, reportedOn });

  it('uses insight 7’s window', () => {
    expect(AFTER_PM_DAYS).toBe(14);
  });

  it('counts a breakdown from the day after the PM to the last day of the window, on the same machine', () => {
    const pm = done('2027-05-01', '2027-05-01', { id: 'pm' });
    const result = pmBreakdownsAfter(
      [pm],
      [
        breakdown('BD-1', '2027-05-01'),
        breakdown('BD-2', '2027-05-02'),
        breakdown('BD-3', '2027-05-15'),
        breakdown('BD-4', '2027-05-16'),
        breakdown('BD-5', '2027-04-30'),
        breakdown('BD-6', '2027-05-05', 'machine-2'),
      ],
      TODAY,
    );
    expect(result.rows).toEqual([
      {
        occurrenceId: 'pm',
        machineId: 'machine-1',
        doneOn: '2027-05-01',
        windowOver: true,
        breakdowns: [
          { ticketId: 'ticket-BD-2', ref: 'BD-2', reportedOn: '2027-05-02', days: 1 },
          { ticketId: 'ticket-BD-3', ref: 'BD-3', reportedOn: '2027-05-15', days: 14 },
        ],
      },
    ]);
    expect(result).toMatchObject({ done: 1, judged: 1, followed: 1, sharePct: 100, breakdowns: 2 });
  });

  it('gives the share of the judged PMs, per machine and in total', () => {
    const dates = [
      done('2027-04-01', '2027-04-01', { id: 'p1' }),
      done('2027-04-20', '2027-04-22', { id: 'p2', machineId: 'machine-2' }),
      done('2027-05-01', '2027-05-01', { id: 'p3', machineId: 'machine-3' }),
      // Done 3 days ago: its window is still running, so it is listed but not judged.
      done('2027-05-29', '2027-05-29', { id: 'p4', machineId: 'machine-2' }),
      date({ id: 'open', plannedOn: '2027-05-20', state: 'locked' }),
      date({ id: 'missed', state: 'missed' }),
    ];
    const result = pmBreakdownsAfter(
      dates,
      [
        breakdown('BD-1', '2027-04-04'),
        breakdown('BD-2', '2027-05-02', 'machine-2'),
        breakdown('BD-3', '2027-05-03', 'machine-2'),
        breakdown('BD-4', '2027-05-31', 'machine-2'),
        breakdown('BD-5', '2027-05-21', 'machine-3'),
      ],
      TODAY,
    );
    // p1 is followed after 3 days, p2 after 10 and 11, p3 only after 20 (not followed), p4 after 2 (not judged).
    expect(result).toMatchObject({
      windowDays: 14,
      done: 4,
      judged: 3,
      followed: 2,
      sharePct: 66.7,
      breakdowns: 4,
    });
    expect(result.machines).toEqual([
      { machineId: 'machine-2', donePms: 2, followedPms: 2, breakdowns: 3 },
      { machineId: 'machine-1', donePms: 1, followedPms: 1, breakdowns: 1 },
    ]);
    expect(result.rows.map((row) => [row.occurrenceId, row.windowOver])).toEqual([
      ['p1', true],
      ['p2', true],
      ['p4', false],
    ]);
  });

  it('counts one breakdown once when it follows two PMs of the machine', () => {
    const result = pmBreakdownsAfter(
      [
        done('2027-05-01', '2027-05-01', { id: 'p1' }),
        done('2027-05-05', '2027-05-05', { id: 'p2' }),
      ],
      [breakdown('BD-1', '2027-05-08')],
      TODAY,
    );
    expect(result).toMatchObject({ followed: 2, breakdowns: 1 });
    expect(result.machines[0]).toMatchObject({ followedPms: 2, breakdowns: 1 });
  });

  it('has no share when no PM is judged', () => {
    expect(pmBreakdownsAfter([], [], TODAY)).toMatchObject({ done: 0, sharePct: null, rows: [] });
    const recent = pmBreakdownsAfter([done('2027-05-30', '2027-05-30')], [], TODAY);
    expect(recent).toMatchObject({ done: 1, judged: 0, followed: 0, sharePct: null });
  });
});

describe('canReadPmFigures', () => {
  it('is for those who plan or agree to PMs', () => {
    const can = (role: ActorContext['role']) =>
      canReadPmFigures({ role, loginId: 'login', personId: null, shared: false });
    expect((['supervisor', 'head', 'plant_head', 'admin'] as const).every(can)).toBe(true);
    expect((['technician', 'operator', 'board'] as const).some(can)).toBe(false);
  });
});
