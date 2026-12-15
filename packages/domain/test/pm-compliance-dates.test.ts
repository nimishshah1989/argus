import { describe, expect, it } from 'vitest';
import type { EngineData, PmDateRow, PmPlanRow, TicketRow } from '../src/index.js';
import { computePmCompliance, judgedInWindow } from '../src/analytics/pm-compliance.js';

/**
 * ADR 0148: the compliance figures judge the plant's planned PM dates. A date done inside its plan's tolerance is on
 * time; missed is overdue; still open is pending until its tolerance has passed; cancelled is a change of plan and is
 * not judged. A PM job a date holds is judged through the date only; a PM job no date holds keeps ticket 50's rule.
 */

const AS_OF = '2026-12-15';
const WINDOW = { from: '2026-01-01', to: AS_OF, asOf: AS_OF };

const plan = (id: string, intervalDays: number): PmPlanRow => ({
  id,
  machineId: null,
  category: null,
  intervalDays,
  createdAt: '2025-06-01T00:00:00.000Z',
  lastDoneOn: null,
  active: true,
  updatedAt: '2025-06-01T00:00:00.000Z',
});

const date = (id: string, over: Partial<PmDateRow>): PmDateRow => ({
  id,
  planId: 'p91',
  machineId: 'm1',
  plannedOn: '2026-10-05',
  state: 'proposed',
  doneOn: null,
  ticketId: null,
  ...over,
});

const pmTicket = (id: string, scheduledOn: string, closedOn: string | null): TicketRow => ({
  id,
  ref: `PM-${id}`,
  kind: 'general',
  status: closedOn === null ? 'open' : 'closed',
  machineId: 'm2',
  reportedAt: `${scheduledOn}T04:00:00.000Z`,
  closedAt: closedOn === null ? null : `${closedOn}T06:00:00.000Z`,
  source: 'live',
  downtimeMin: null,
  repairMin: null,
  workType: null,
  raisedChannel: 'pm',
  scheduledOn,
});

const data = (pmDates: PmDateRow[], tickets: TicketRow[] = []): EngineData => ({
  timeZone: 'Asia/Kolkata',
  machines: [],
  moves: [],
  tickets,
  tasks: [],
  reports: [],
  people: [],
  lists: {},
  // A 91-day plan has a ±7-day tolerance (`pmToleranceDays`).
  pmPlans: [plan('p91', 91)],
  pmDates,
});

const pmOf = (rows: PmDateRow[], tickets: TicketRow[] = []) =>
  computePmCompliance(data(rows, tickets), WINDOW).value.pm;

describe('PM compliance from the planned PM dates (ADR 0148)', () => {
  it('judges a done date by the day it was done against its plan’s tolerance', () => {
    const pm = pmOf([
      date('on', { state: 'done', doneOn: '2026-10-09' }),
      date('early', { state: 'done', doneOn: '2026-09-20' }),
      date('late', { state: 'done', doneOn: '2026-10-20' }),
    ]);
    expect(pm).toMatchObject({ onTime: 1, early: 1, late: 1, eligible: 3, pct: 33.3 });
  });

  it('counts a missed date as not done, and leaves a cancelled date out of the count', () => {
    const pm = pmOf([
      date('done', { state: 'done', doneOn: '2026-10-05' }),
      date('missed', { state: 'missed', plannedOn: '2026-11-02' }),
      date('cancelled', { state: 'cancelled', plannedOn: '2026-11-03' }),
    ]);
    expect(pm).toMatchObject({ onTime: 1, overdue: 1, cancelled: 0, eligible: 2, pct: 50 });
  });

  it('holds an open date as pending inside its tolerance, and judges it overdue once that has passed', () => {
    const pm = pmOf([
      date('soon', { plannedOn: '2026-12-10', state: 'confirmed' }),
      date('passed', { plannedOn: '2026-11-30', state: 'locked' }),
    ]);
    expect(pm).toMatchObject({ pending: 1, overdue: 1, eligible: 1, pct: 0 });
  });

  it('judges schedule compliance by the end of the planned week', () => {
    const schedule = computePmCompliance(
      data([
        // Planned Monday 5 Oct; done Saturday 10 Oct: inside the week.
        date('in-week', { state: 'done', doneOn: '2026-10-10' }),
        // Done the next Monday: on time for PM (±7 days), missed for the schedule.
        date('next-week', { plannedOn: '2026-10-06', state: 'done', doneOn: '2026-10-12' }),
      ]),
      WINDOW,
    ).value.schedule;
    expect(schedule).toMatchObject({ done: 1, missed: 1, eligible: 2, pct: 50 });
  });

  it('judges a job its date holds once, through the date, and a job no date holds by its own close', () => {
    const held = pmTicket('held', '2026-10-05', '2026-10-06');
    const alone = pmTicket('alone', '2026-08-03', null);
    const result = computePmCompliance(
      data([date('d', { state: 'done', doneOn: '2026-10-06', ticketId: 'held' })], [held, alone]),
      WINDOW,
    );
    expect(result.value.pm).toMatchObject({ onTime: 1, overdue: 1, eligible: 2 });
    // Only visits with a work order have a row to open.
    expect(result.drillIds).toEqual(['alone', 'held']);
  });

  it('reads only the dates planned inside the window, and a done day after the as-of has not happened yet', () => {
    const rows = judgedInWindow(
      data([
        date('before', { plannedOn: '2025-12-20', state: 'missed' }),
        date('future-done', { plannedOn: '2026-12-14', state: 'done', doneOn: '2026-12-16' }),
      ]),
      WINDOW,
    );
    expect(rows.map((r) => [r.sortKey, r.pm, r.doneOn])).toEqual([
      ['future-done', 'pending', null],
    ]);
  });

  it('keeps a plant with no dates on ticket 50’s rule', () => {
    const pm = pmOf([], [pmTicket('a', '2026-10-05', '2026-10-06')]);
    expect(pm).toMatchObject({ onTime: 1, eligible: 1, pct: 100 });
  });
});
