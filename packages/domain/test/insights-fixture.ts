import type {
  InsightEvent,
  InsightInput,
  InsightMachine,
  InsightReport,
  InsightTicket,
} from '../src/insights/index.js';

/** Small builders for the insight tests: made-up machines and people, no plant data. */
export const AS_OF = '2026-12-10';
export const TZ = 'Asia/Kolkata';

export function machine(id: string, extra: Partial<InsightMachine> = {}): InsightMachine {
  return {
    id,
    code: id.toUpperCase(),
    cell: 'C1',
    segment: 'CNC',
    make: 'Acme',
    model: 'VM-1',
    criticality: 'A',
    status: 'active',
    ...extra,
  };
}

export function ticket(id: string, extra: Partial<InsightTicket> = {}): InsightTicket {
  return {
    id,
    ref: `BD-${id}`,
    kind: 'stopped',
    status: 'closed',
    machineId: 'm1',
    reportedAt: '2026-12-01T05:00:00Z',
    closedAt: '2026-12-01T09:00:00Z',
    source: 'live',
    raisedChannel: 'floor',
    responseMin: 0,
    activeMin: 0,
    waitMin: 0,
    vendorMin: 0,
    handoverWaitMin: 0,
    downtimeMin: 0,
    repairMin: 0,
    transfers: 0,
    scheduledOn: null,
    ...extra,
  };
}

export function report(id: string, extra: Partial<InsightReport> = {}): InsightReport {
  return {
    id,
    ticketId: null,
    machineId: 'm1',
    date: '2026-12-01',
    shift: '1',
    problem: 'Spindle noise',
    correctiveAction: null,
    downtimeMin: 60,
    responseMin: null,
    maintCode: 'BD',
    maintLabel: null,
    category: 'Mechanical',
    spareUsed: null,
    spareCost: null,
    doneBy: [],
    failure: { component: null, mode: null, cause: null, action: null },
    readings: null,
    ...extra,
  };
}

export function event(
  ticketId: string,
  type: string,
  at: string,
  extra: Partial<InsightEvent> = {},
): InsightEvent {
  return { ticketId, type, at, reason: null, isVendor: false, ...extra };
}

export function input(extra: Partial<InsightInput> = {}): InsightInput {
  return {
    asOf: AS_OF,
    from: null,
    timeZone: TZ,
    machines: [machine('m1'), machine('m2'), machine('m3', { model: 'VM-2' })],
    people: [],
    tickets: [],
    events: [],
    reports: [],
    pmPlans: [],
    interventions: [],
    cover: [],
    waitReasons: [],
    rupeesPerHour: 1800,
    ...extra,
  };
}

/** A plant date `days` before `AS_OF`. */
export function daysAgo(days: number): string {
  const at = new Date(`${AS_OF}T00:00:00Z`).getTime() - days * 86_400_000;
  return new Date(at).toISOString().slice(0, 10);
}
