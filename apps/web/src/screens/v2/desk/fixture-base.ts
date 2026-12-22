import type { Config, Ticket } from '../../../api.js';

/**
 * What the desk's two fixtures share (the Open frame in fixture.ts, Mine and Team in team-fixture.ts): one invented
 * plant at 11:30 in Kolkata on 25 Nov 2026, its seven machines and people, and a full ticket row.
 */
export const NOW = '2026-11-25T06:00:00.000Z';
export const ago = (minutes: number): string =>
  new Date(Date.parse(NOW) - minutes * 60_000).toISOString();

const MACHINES = [
  ['m1', 'LT-08'],
  ['m2', 'VC-17'],
  ['m3', 'VC-03'],
  ['m4', 'CNC-02'],
  ['m5', 'GRD-07'],
  ['m6', 'DRL-04'],
  ['m7', 'HMC-11'],
].map(([id, code]) => ({
  id: id!,
  code: code!,
  category: 'Machining',
  cell: 'Cell 1',
  segment_id: null,
  group_id: null,
  criticality: 'B' as const,
}));

/** The desk plant's settings; `lists` differs between the Open and Mine/Team frames. */
export const deskConfig = (lists: Record<string, unknown[]>): Config =>
  ({
    features: {},
    language: 'en',
    timeZone: 'Asia/Kolkata',
    lists,
    segments: [],
    groups: [],
    machines: MACHINES,
    people: [
      { id: 'p1', name: 'Tech A', team: 'Maintenance', title: 'Technician', active: true },
      { id: 'p2', name: 'Tech B', team: 'Maintenance', title: 'Technician', active: true },
      { id: 'p3', name: 'Operator A', team: 'Production', title: 'Operator', active: true },
    ],
    shifts: [],
    severityMatrix: {},
    i18nOverrides: {},
    slaPolicies: [],
    fp: 'fp',
  }) as unknown as Config;

/** A closed or worked ticket's figures; each frame sets its own wait. */
export const deskFigures = (waitMin: number) => ({
  responseMin: 12,
  activeMin: 30,
  waitMin,
  vendorMin: 0,
  handoverWaitMin: 0,
  downAccMin: 0,
  downtimeMin: 0,
  followMin: 0,
  repairMin: 30,
  perPerson: {},
});

/** One ticket row with every field the reply carries; `fields` overrides. */
export function ticket(id: string, ref: string, fields: Partial<Ticket>): Ticket {
  return {
    id,
    ref,
    problem: 'Spindle noise',
    kind: 'stopped',
    status: 'open',
    machineId: null,
    reportedByPersonId: 'p3',
    leadPersonId: null,
    transferToPersonId: null,
    transferToShift: null,
    waitReason: null,
    assignedToPersonId: null,
    closedByPersonId: null,
    closeNote: null,
    taskReason: null,
    taskExpectedOn: null,
    location: null,
    workType: null,
    problemLang: null,
    reportedByRole: null,
    parentId: null,
    waitingSpare: null,
    raisedLoginId: null,
    reportedAt: ago(60),
    startedAt: null,
    segmentStartedAt: null,
    handoverSince: null,
    waitSince: null,
    machineRunningAt: null,
    machineStoppedAt: null,
    closedAt: null,
    kindUpgradedAt: null,
    expectedBackAt: null,
    selfStarted: false,
    handedOver: false,
    urgent: false,
    transfers: 0,
    lastEventSeq: 1,
    taskDownMin: null,
    closeKind: null,
    figures: null,
    severity: 'S2',
    criticalitySnapshot: 'B',
    raisedChannel: 'web',
    machineSnapshot: null,
    sla: null,
    handback: null,
    canAcknowledge: false,
    ...fields,
  } as Ticket;
}
