import { describe, expect, it } from 'vitest';
import {
  monthDates,
  workFlowMonth,
  type FlowEvent,
  type FlowInput,
  type FlowStretch,
  type FlowTicket,
} from '../src/workflow/index.js';

/** The Work Flow month (ADR 0110), on a small plant in Asia/Kolkata. */
const ZONE = 'Asia/Kolkata';
const ist = (date: string, clock: string): string =>
  new Date(`${date}T${clock}:00+05:30`).toISOString();

function ticket(id: string, at: string, extra: Partial<FlowTicket> = {}): FlowTicket {
  return {
    id,
    ref: `BD-${id}`,
    kind: 'stopped',
    status: 'closed',
    live: true,
    planned: false,
    machineId: 'm1',
    place: 'VMC-01',
    category: 'VMC',
    reportedAt: at,
    closedAt: at,
    responseMin: null,
    activeMin: null,
    waitMin: null,
    vendorMin: null,
    handoverWaitMin: null,
    downtimeMin: null,
    transfers: 0,
    waitReason: null,
    waitSince: null,
    assignedToPersonId: null,
    handbackSince: null,
    ...extra,
  };
}

const stretch = (
  personId: string,
  ticketId: string,
  from: string,
  to: string | null,
): FlowStretch => ({
  personId,
  ticketId,
  role: 'lead',
  startedAt: from,
  endedAt: to,
  endReason: to === null ? null : 'close',
});
const paused = (s: FlowStretch): FlowStretch => ({ ...s, endReason: 'pause' });

function input(extra: Partial<FlowInput>): FlowInput {
  return {
    timeZone: ZONE,
    now: ist('2026-12-31', '23:59'),
    people: [
      { id: 'p1', name: 'Asha', active: true },
      { id: 'p2', name: 'Bala', active: true },
    ],
    tickets: [],
    events: [],
    stretches: [],
    waitReasons: [{ code: 'spare', label: 'Waiting for a spare' }],
    ...extra,
  };
}

describe('the Work Flow month', () => {
  it('lists every plant date of the month', () => {
    expect(monthDates('2026-12')).toHaveLength(31);
    expect(monthDates('2026-02').at(-1)).toBe('2026-02-28');
    expect(() => monthDates('2026-13-01')).toThrow(RangeError);
  });

  it('counts live breakdowns only, and says how many had a response time', () => {
    const month = workFlowMonth(
      input({
        tickets: [
          ticket('1', ist('2026-12-01', '09:00'), { responseMin: 10, activeMin: 30 }),
          ticket('2', ist('2026-12-02', '09:00'), { responseMin: 30, activeMin: 50 }),
          ticket('3', ist('2026-12-03', '09:00')),
          ticket('4', ist('2026-12-03', '10:00'), { status: 'cancelled' }),
          ticket('old', ist('2026-12-03', '10:00'), { live: false, responseMin: 999 }),
          ticket('pm', ist('2026-12-03', '10:00'), { planned: true, kind: 'general' }),
          ticket('nov', ist('2026-11-30', '10:00'), { responseMin: 500 }),
        ],
      }),
      '2026-12',
    );
    expect(month.metrics.raised).toBe(3);
    expect(month.metrics.closed).toBe(3);
    expect(month.metrics.cancelled).toBe(1);
    expect(month.metrics.response).toEqual({
      avgMin: 20,
      medianMin: 20,
      p90Min: 30,
      coverage: { rows: 2, of: 3 },
    });
    expect(month.metrics.handsOn.coverage).toEqual({ rows: 2, of: 3 });
    expect(month.months).toEqual(['2026-11', '2026-12']);
  });

  it('files a breakdown raised at 01:00 plant time under that plant day', () => {
    const month = workFlowMonth(
      input({ tickets: [ticket('1', '2026-11-30T19:30:00Z')] }),
      '2026-12',
    );
    expect(month.raised[0]).toMatchObject({ date: '2026-12-01', minute: 60 });
    expect(month.byHour.grid[1]![1]).toBe(1); // 1 Dec 2026 is a Tuesday
  });

  it('splits the average downtime into parts that never add to more than the downtime', () => {
    const month = workFlowMonth(
      input({
        tickets: [
          ticket('1', ist('2026-12-01', '09:00'), {
            downtimeMin: 200,
            responseMin: 20,
            activeMin: 100,
            waitMin: 40,
            handoverWaitMin: 10,
          }),
          ticket('2', ist('2026-12-02', '09:00'), { downtimeMin: 100, responseMin: 10 }),
          ticket('3', ist('2026-12-02', '11:00')),
        ],
      }),
      '2026-12',
    );
    const a = month.anatomy;
    expect(a.coverage).toEqual({ rows: 2, of: 3 });
    expect(a).toMatchObject({
      downMin: 150,
      waitingToStartMin: 15,
      handsOnMin: 50,
      waitingMin: 20,
      handoverMin: 5,
      otherMin: 60,
    });
    expect(a.waitingToStartMin + a.handsOnMin + a.waitingMin + a.handoverMin + a.otherMin).toBe(
      a.downMin,
    );
  });

  it('shows who was engaged by day, in name order, and never ranks them', () => {
    const month = workFlowMonth(
      input({
        tickets: [ticket('1', ist('2026-12-01', '09:00')), ticket('2', ist('2026-12-01', '11:00'))],
        stretches: [
          stretch('p2', '1', ist('2026-12-01', '09:10'), ist('2026-12-01', '12:10')),
          stretch('p1', '2', ist('2026-12-01', '11:30'), ist('2026-12-01', '12:00')),
          stretch('p1', '1', ist('2026-12-01', '08:00'), ist('2026-12-01', '08:30')),
        ],
      }),
      '2026-12',
    );
    expect(month.people.map((p) => p.name)).toEqual(['Asha', 'Bala']);
    expect(month.people[1]).toMatchObject({ workedMin: 180, jobs: 1, daysWithWork: 1 });
    expect(month.people[0]!.days).toEqual([
      { date: '2026-12-01', workedMin: 60, longMin: 0, raisedWhileNothing: 2 },
    ]);
    expect(month.metrics.loggedMin).toBe(240);
    expect(month.metrics.sharedJobs).toBe(1);
  });

  it('judges "nothing logged" inside each person\'s own logged day, as the earlier tool did', () => {
    const month = workFlowMonth(
      input({
        tickets: [
          ticket('early', ist('2026-12-01', '06:00'), { responseMin: 60 }),
          ticket('gap', ist('2026-12-01', '10:00'), { responseMin: 5 }),
          ticket('busy', ist('2026-12-01', '08:15'), { responseMin: 40 }),
          ticket('quiet', ist('2026-12-05', '10:00'), { responseMin: 90 }),
        ],
        stretches: [
          stretch('p1', 'x', ist('2026-12-01', '08:00'), ist('2026-12-01', '09:00')),
          stretch('p1', 'y', ist('2026-12-01', '11:00'), ist('2026-12-01', '12:00')),
        ],
      }),
      '2026-12',
    );
    const of = (id: string) => month.raised.find((r) => r.ticketId === id)!;
    // before the first logged work of the day: outside the logged day, so neither busy nor "nothing logged"
    expect(of('early')).toMatchObject({ nothingLogged: 0, busy: 0, active: 1 });
    expect(of('gap')).toMatchObject({ nothingLogged: 1, busy: 0 });
    expect(of('busy')).toMatchObject({ nothingLogged: 0, busy: 1 });
    expect(of('quiet')).toMatchObject({ active: 0 });
    expect(month.raisedGroups).toEqual({
      nothingLogged: { breakdowns: 1, medianResponseMin: 5 },
      allBusy: { breakdowns: 1, medianResponseMin: 40 },
      nobody: { breakdowns: 1, medianResponseMin: 90 },
    });
  });

  it('counts pauses by the reason typed, and who fixed what by category', () => {
    const events: FlowEvent[] = [
      { ticketId: '1', type: 'pause', at: ist('2026-12-01', '10:00'), reason: 'spare' },
      { ticketId: '1', type: 'resume', at: ist('2026-12-01', '11:00'), reason: null },
      { ticketId: '1', type: 'pause', at: ist('2026-12-01', '12:00'), reason: 'spare' },
      { ticketId: '2', type: 'pause', at: ist('2026-12-02', '10:00'), reason: null },
      { ticketId: '2', type: 'transfer', at: ist('2026-12-02', '10:30'), reason: null },
    ];
    const month = workFlowMonth(
      input({
        tickets: [
          ticket('1', ist('2026-12-01', '09:00'), { waitMin: 90, vendorMin: 0 }),
          ticket('2', ist('2026-12-02', '09:00'), { waitMin: 30, vendorMin: 30, category: 'HMC' }),
        ],
        events,
        stretches: [
          paused(stretch('p1', '1', ist('2026-12-01', '09:00'), ist('2026-12-01', '10:00'))),
          paused(stretch('p1', '2', ist('2026-12-02', '09:00'), ist('2026-12-02', '10:00'))),
          stretch('p2', '2', ist('2026-12-02', '10:30'), ist('2026-12-02', '11:00')),
        ],
      }),
      '2026-12',
    );
    expect(month.metrics).toMatchObject({ pausedJobs: 2, pauses: 3, handedOver: 1 });
    expect(month.pauses).toEqual({
      waitMin: 120,
      vendorMin: 30,
      reasons: [
        { code: 'spare', label: 'Waiting for a spare', pauses: 2, jobs: 1 },
        { code: '', label: '', pauses: 1, jobs: 1 },
      ],
    });
    expect(month.fixes.categories).toEqual(['HMC', 'VMC']);
    expect(month.fixes.rows).toEqual([
      { personId: 'p1', name: 'Asha', counts: [1, 1], total: 2 },
      { personId: 'p2', name: 'Bala', counts: [1, 0], total: 1 },
    ]);
  });

  it('lists what has not started yet before the ten slowest starts', () => {
    const month = workFlowMonth(
      input({
        now: ist('2026-12-02', '10:00'),
        tickets: [
          ticket('a', ist('2026-12-02', '09:00'), { status: 'open', closedAt: null }),
          ...Array.from({ length: 12 }, (_, i) =>
            ticket(`s${i}`, ist('2026-12-01', '09:00'), { responseMin: i }),
          ),
        ],
      }),
      '2026-12',
    );
    expect(month.slowStarts).toHaveLength(11);
    expect(month.slowStarts[0]).toMatchObject({ ticketId: 'a', started: false, waitedMin: 60 });
    expect(month.slowStarts[1]).toMatchObject({ ticketId: 's11', started: true, waitedMin: 11 });
  });

  it('says what is happening now: who is on what, what is paused and why, what waits for handback', () => {
    const month = workFlowMonth(
      input({
        now: ist('2026-12-02', '10:00'),
        tickets: [
          ticket('w', ist('2026-12-02', '09:00'), { status: 'working', closedAt: null }),
          ticket('p', ist('2026-12-02', '08:00'), {
            status: 'waiting',
            closedAt: null,
            waitReason: 'spare',
            waitSince: ist('2026-12-02', '08:30'),
            assignedToPersonId: 'p2',
          }),
          ticket('h', ist('2026-12-01', '08:00'), { handbackSince: ist('2026-12-01', '09:00') }),
          ticket('o', ist('2026-12-02', '09:50'), { status: 'open', closedAt: null }),
        ],
        stretches: [stretch('p1', 'w', ist('2026-12-02', '09:05'), null)],
      }),
      '2026-12',
    );
    expect(month.now.working).toEqual([
      {
        ticketId: 'w',
        ref: 'BD-w',
        place: 'VMC-01',
        personIds: ['p1'],
        since: ist('2026-12-02', '09:05'),
      },
    ]);
    expect(month.now.paused[0]).toMatchObject({
      ticketId: 'p',
      reason: 'spare',
      assignedToPersonId: 'p2',
    });
    expect(month.now.handback.map((t) => t.ticketId)).toEqual(['h']);
    expect(month.now.notStarted.map((t) => t.ticketId)).toEqual(['o']);
  });

  it('opens one day: a full day per person with logged work, and the breakdowns raised in it', () => {
    const month = workFlowMonth(
      input({
        tickets: [ticket('1', ist('2026-12-01', '09:00'), { responseMin: 10 })],
        stretches: [
          stretch('p2', '1', ist('2026-12-01', '09:10'), ist('2026-12-01', '10:10')),
          stretch('p1', '1', ist('2026-12-02', '09:10'), ist('2026-12-02', '10:10')),
        ],
      }),
      '2026-12',
      '2026-12-01',
    );
    expect(month.day!.people.map((p) => p.name)).toEqual(['Bala']);
    const blocks = month.day!.people[0]!.blocks;
    expect(blocks.reduce((total, b) => total + (b.to - b.from), 0)).toBe(1440);
    expect(month.day!.raised).toHaveLength(1);
    expect(month.day!.raised[0]).toMatchObject({ startedByPersonId: 'p2', minute: 540 });
    expect(workFlowMonth(input({}), '2026-12', '2026-11-30').day).toBeNull();
  });
});

describe('review points', () => {
  it('counts a job whose only minutes this month lie beyond four hours', () => {
    const month = workFlowMonth(
      input({
        stretches: [stretch('p1', 'x', ist('2026-11-30', '18:00'), ist('2026-12-01', '02:00'))],
      }),
      '2026-12',
    );
    expect(month.people[0]).toMatchObject({ jobs: 1, workedMin: 0 });
    expect(month.people[0]!.days[0]).toMatchObject({ date: '2026-12-01', longMin: 120 });
  });

  it('lists only breakdowns as not started, never a support or general ticket', () => {
    const open = { status: 'open', closedAt: null } as const;
    const month = workFlowMonth(
      input({
        tickets: [
          ticket('bd', ist('2026-12-02', '09:00'), open),
          ticket('help', ist('2026-12-02', '09:00'), { ...open, kind: 'support' }),
        ],
      }),
      '2026-12',
    );
    expect(month.now.notStarted.map((t) => t.ticketId)).toEqual(['bd']);
  });

  it('refuses a year it cannot place', () => {
    expect(() => monthDates('0099-01')).toThrow(RangeError);
  });
});
