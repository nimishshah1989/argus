import { describe, expect, it } from 'vitest';
import type { EngineData, MachineRow, PmPlanRow } from '../src/index.js';
import { computePmCompliance } from '../src/analytics/pm-compliance.js';
import { workFlowMonth, type FlowInput, type FlowTicket } from '../src/workflow/index.js';

/**
 * Two figures that read wrong beside the page they sit on (30 Dec check): PM compliance at 100 % beside PMs the calendar
 * marks "Planned, late", and Work flow's "Paused 0 min in all" beside two jobs paused right now.
 */

const machine = (id: string, code: string): MachineRow => ({
  id,
  code,
  segment: 'CNC',
  category: 'VMC',
  cell: '1',
  location: null,
  make: null,
  model: null,
  controller: null,
  year: 2020,
  purchasedOn: null,
  powerKw: null,
  capacityKva: null,
  assetCode: null,
  status: 'active',
  criticality: null,
  excludedFromProduction: false,
  metadata: {},
});

const plan = (id: string, machineId: string, lastDoneOn: string): PmPlanRow => ({
  id,
  machineId,
  category: null,
  intervalDays: 30,
  createdAt: '2026-01-01T00:00:00.000Z',
  lastDoneOn,
  active: true,
  updatedAt: '2026-01-01T00:00:00.000Z',
});

describe('PM compliance judges a PM the plan said was due though nobody dated or raised it', () => {
  const data: EngineData = {
    timeZone: 'Asia/Kolkata',
    machines: [machine('m1', 'VC-1'), machine('m2', 'VC-2'), machine('m3', 'VC-3')],
    moves: [],
    tasks: [],
    reports: [],
    people: [],
    lists: {},
    tickets: [],
    // VC-1 is dated and done on time (its plan's clock moved to 1 Dec); VC-2 has no date, its plan's next due (19 Nov) is long past its ±2 days;
    // VC-3 has no date either, but its next due (24 Dec) is still inside its tolerance on 25 Dec.
    pmPlans: [
      plan('p1', 'm1', '2026-12-01'),
      plan('p2', 'm2', '2026-10-20'),
      plan('p3', 'm3', '2026-11-24'),
    ],
    pmDates: [
      {
        id: 'd1',
        planId: 'p1',
        machineId: 'm1',
        plannedOn: '2026-12-01',
        state: 'done',
        doneOn: '2026-12-01',
        ticketId: null,
      },
    ],
  };
  const { value } = computePmCompliance(data, {
    from: '2026-01-01',
    to: '2026-12-25',
    asOf: '2026-12-25',
  });

  it('counts the long-past one as overdue and the recent one as still inside its tolerance', () => {
    expect(value.pm).toMatchObject({ onTime: 1, overdue: 1, pending: 1, eligible: 2, pct: 50 });
  });

  it('counts its week as missed once the week is over', () => {
    expect(value.schedule).toMatchObject({ done: 1, missed: 1, pending: 1, eligible: 2 });
  });

  it('leaves a machine alone once it holds an open date: the date is the plan', () => {
    const dated = {
      ...data,
      pmDates: [
        ...data.pmDates!,
        {
          id: 'd2',
          planId: 'p2',
          machineId: 'm2',
          plannedOn: '2026-12-28',
          state: 'proposed' as const,
          doneOn: null,
          ticketId: null,
        },
      ],
    };
    const again = computePmCompliance(dated, {
      from: '2026-01-01',
      to: '2026-12-25',
      asOf: '2026-12-25',
    });
    expect(again.value.pm).toMatchObject({ onTime: 1, overdue: 0, pending: 1, eligible: 1 });
  });
});

describe('Work flow counts a pause that is still going', () => {
  const ist = (date: string, clock: string): string =>
    new Date(`${date}T${clock}:00+05:30`).toISOString();
  const ticket = (id: string, extra: Partial<FlowTicket>): FlowTicket => ({
    id,
    ref: `BD-${id}`,
    kind: 'stopped',
    status: 'closed',
    live: true,
    planned: false,
    machineId: 'm1',
    place: 'VMC-01',
    category: 'VMC',
    reportedAt: ist('2026-12-10', '09:00'),
    closedAt: null,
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
  });
  const input: FlowInput = {
    timeZone: 'Asia/Kolkata',
    now: ist('2026-12-10', '12:00'),
    people: [],
    stretches: [],
    events: [],
    waitReasons: [],
    tickets: [
      // Paused for 30 minutes earlier and resumed: its stored minutes hold it.
      ticket('t1', { status: 'closed', closedAt: ist('2026-12-10', '11:00'), waitMin: 30 }),
      // Paused at 10:30 and still waiting at noon: 90 minutes, not 0.
      ticket('t2', { status: 'waiting', waitSince: ist('2026-12-10', '10:30'), waitMin: 0 }),
      // A cancelled job is not counted, paused or not.
      ticket('t3', { status: 'cancelled', waitSince: ist('2026-12-10', '10:00') }),
    ],
  };

  it('runs it to the moment the page is read', () => {
    expect(workFlowMonth(input, '2026-12').pauses.waitMin).toBe(120);
  });
});
