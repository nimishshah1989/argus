import type { Basis, Insights } from '@uptimo/domain/insights';

/**
 * A `GET /analytics/insights` reply on an invented plant (answer-key placeholder codes and names), for the gallery
 * (`/gallery?view=v2-insights`) and the adapters' tests. `insightsFixture` has a finding in every insight; `thinFixture`
 * is the first weeks on the floor, with too few rows to judge anything.
 */
const AS_OF = '2026-12-12';
const FROM = '2026-09-14';
const enough = (rows: number, needed: number): Basis => ({
  rows,
  needed,
  enough: rows >= needed,
  from: FROM,
  to: AS_OF,
});
const M = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;

/** The plant's machine list: id to code, as `/config` gives it. */
export const FIXTURE_MACHINES = [
  { id: M(1), code: 'TC-12' },
  { id: M(2), code: 'VMC-3' },
  { id: M(3), code: 'HMC-7' },
  { id: M(4), code: 'GR-2' },
];
export const fixtureCodeOf = (id: string): string | null =>
  FIXTURE_MACHINES.find((m) => m.id === id)?.code ?? null;

const split = (
  key: string,
  label: string,
  tickets: number,
  h: [number, number, number, number, number],
) => ({
  key,
  label,
  tickets,
  hours: { response: h[0], waiting: h[1], vendor: h[2], handover: h[3], repair: h[4] },
  totalHours: h.reduce((a, b) => a + b, 0),
});
const cell = (rows: number, medianMin: number | null) => ({ rows, medianMin });
const advice = (n: number, pattern: 'early-life' | 'random' | 'wear-out', meanDays: number) => ({
  machineId: M(n),
  pattern,
  shape: pattern === 'wear-out' ? 2.1 : pattern === 'random' ? 1.1 : 0.7,
  meanDays,
  suggestedPmDays: pattern === 'wear-out' ? 21.4 : null,
  currentPmDays: 30,
  fromCategory: false,
  trend: 'no_clear_trend' as const,
  sentence:
    pattern === 'wear-out'
      ? `Wears out: about every ${meanDays} days on average. PM every 21 days would catch most of it; its PM plan is every 30 days.`
      : pattern === 'random'
        ? `Breaks down at random, about every ${meanDays} days. Fixed-interval PM will not prevent it: keep its spares ready and check its condition instead.`
        : `Breaks down soon after repairs (about every ${meanDays} days on average). More PM will not help: check how the last fixes and parts were done.`,
});

export const insightsFixture: Insights = {
  asOf: AS_OF,
  downtimeSplit: {
    basis: enough(64, 20),
    plant: split('plant', 'Plant', 64, [21.5, 48.2, 12.4, 6.1, 92.3]),
    shares: { response: 0.119, waiting: 0.267, vendor: 0.069, handover: 0.034, repair: 0.511 },
    leadingWait: { part: 'waiting', share: 0.267 },
    byMachine: [
      split(M(1), 'TC-12', 14, [4.5, 18.0, 6.0, 1.0, 22.5]),
      split(M(2), 'VMC-3', 9, [3.0, 9.5, 0, 2.0, 15.0]),
    ],
    byCell: [],
    ticketIds: [],
  },
  waits: {
    basis: enough(31, 10),
    totalHours: 60.6,
    byReason: [
      {
        key: 'spares',
        label: 'Waiting for spares',
        waits: 18,
        hours: 41.2,
        ticketIds: [],
        isVendor: false,
      },
      {
        key: 'vendor',
        label: 'Vendor visit',
        waits: 5,
        hours: 12.4,
        ticketIds: [],
        isVendor: true,
      },
    ],
    byPart: [
      { key: 'spindle-bearing', label: 'Spindle bearing', waits: 4, hours: 16.0, ticketIds: [] },
    ],
    byVendor: [{ key: 'acme', label: 'Vendor A', waits: 5, hours: 12.4, ticketIds: [] }],
  },
  firstFix: {
    basis: enough(120, 30),
    fixes7: 118,
    bounced7: 6,
    heldRate7: 0.949,
    fixes30: 110,
    bounced30: 13,
    heldRate30: 0.882,
    bounces: [
      {
        machineId: M(1),
        machineCode: 'TC-12',
        fault: 'Coolant leak',
        firstReportId: 'r1',
        firstTicketId: null,
        firstDate: '2026-11-28',
        repeatReportId: 'r2',
        repeatTicketId: null,
        repeatDate: '2026-12-02',
        days: 4,
        repeatDowntimeHours: 3.5,
      },
    ],
    byMachine: [{ machineId: M(1), code: 'TC-12', bounces: 3 }],
    disputes: [],
  },
  responseHours: {
    basis: enough(88, 30),
    plant: cell(88, 24),
    byBand: Array.from({ length: 12 }, (_, i) => cell(i < 2 ? 9 : 7, i === 1 ? 62 : 22)),
    byWeekday: Array.from({ length: 7 }, (_, i) => cell(i < 4 ? 13 : 12, i === 6 ? 40 : 23)),
    byGrid: [],
    byShift: [
      { shift: 'A', ...cell(40, 20) },
      { shift: 'B', ...cell(30, 25) },
      { shift: 'C', ...cell(18, 48) },
    ],
    slowest: { band: 1, medianMin: 62, times: 2.6 },
  },
  reliabilityAdvice: {
    [M(1)]: advice(1, 'wear-out', 34),
    [M(2)]: advice(2, 'random', 18),
    [M(3)]: advice(3, 'early-life', 9),
    // A machine the plant's list does not hold: left out, never printed by id.
    [M(99)]: advice(99, 'random', 40),
  },
  coverage: {
    basis: enough(140, 30),
    machines: [
      {
        key: M(3),
        label: 'HMC-7',
        fixes: 11,
        fixers: [{ personId: 'p1', name: 'Person 11', active: true, fixes: 11 }],
        risk: 'single',
      },
      {
        key: M(4),
        label: 'GR-2',
        fixes: 4,
        fixers: [{ personId: 'p2', name: 'Person 46', active: false, fixes: 4 }],
        risk: 'none-active',
      },
      {
        key: M(1),
        label: 'TC-12',
        fixes: 30,
        fixers: [
          { personId: 'p3', name: 'Person 02', active: true, fixes: 20 },
          { personId: 'p1', name: 'Person 11', active: true, fixes: 10 },
        ],
        risk: null,
      },
    ],
    categories: [{ key: 'Grinder', label: 'Grinder', fixes: 4, fixers: [], risk: 'none-active' }],
  },
  pmEffect: {
    basis: enough(60, 20),
    pmJobs: 60,
    followed: 9,
    observedShare: 0.15,
    expectedShare: 0.06,
    afterPm: [
      {
        pmTicketId: 't1',
        machineId: M(2),
        machineCode: 'VMC-3',
        pmDate: '2026-11-10',
        breakdownReportId: 'r3',
        breakdownTicketId: null,
        breakdownDate: '2026-11-13',
        days: 3,
      },
    ],
    onTime: { machines: 20, breakdownsPer30Days: 0.8 },
    late: { machines: 6, breakdownsPer30Days: 1.9 },
    lateMachines: [],
  },
  failureModes: {
    basis: enough(52, 20),
    coded: 52,
    components: [
      {
        component: 'Spindle bearing',
        failures: 9,
        downtimeHours: 31.5,
        machines: 4,
        topMode: 'Overheating',
        topCause: 'Lubrication',
        medianLifeDays: 84,
        reportIds: [],
      },
      {
        component: 'Coolant pump',
        failures: 6,
        downtimeHours: 8.0,
        machines: 3,
        topMode: 'Leak',
        topCause: null,
        medianLifeDays: null,
        reportIds: [],
      },
    ],
    models: [],
  },
  pmDrift: {
    basis: enough(40, 10),
    series: [],
    flagged: [
      {
        machineId: M(1),
        machineCode: 'TC-12',
        itemId: 'i1',
        label: 'Spindle temperature',
        unit: '°C',
        readings: 8,
        points: [{ date: '2026-12-01', value: 61.5, reportId: 'r4', ticketId: null }],
        band: { mean: 48, low: 42, high: 54 },
        flag: 'outside',
        direction: 'up',
      },
    ],
  },
  changes: [
    {
      interventionId: 'c1',
      machineId: M(1),
      machineCode: 'TC-12',
      changedOn: '2026-06-01',
      what: 'Spindle rebuilt',
      daysAfter: 194,
      target: { machines: 1, before: 9, after: 3, beforePer30: 1.5, afterPer30: 0.5 },
      control: {
        machines: 4,
        before: 20,
        after: 19,
        beforePer30: 0.8,
        afterPer30: 0.8,
        basis: 'model',
      },
      ratio: 0.35,
      verdict: 'worked',
    },
    {
      interventionId: 'c2',
      machineId: M(2),
      machineCode: 'VMC-3',
      changedOn: '2026-11-20',
      what: 'PM moved to every 15 days',
      daysAfter: 22,
      target: { machines: 1, before: 4, after: 1, beforePer30: 0.7, afterPer30: 1.4 },
      control: { machines: 0, before: 0, after: 0, beforePer30: 0, afterPer30: 0, basis: 'none' },
      ratio: null,
      verdict: 'too-early',
    },
  ],
  coverClaims: {
    basis: enough(30, 5),
    claims: [
      {
        reportId: 'r5',
        ticketId: null,
        machineId: M(2),
        machineCode: 'VMC-3',
        date: '2026-10-04',
        spare: 'Servo motor',
        cost: 84000,
        coverKind: 'warranty',
        vendor: 'Vendor A',
        coverEnds: '2027-03-31',
      },
    ],
    totalCost: 84000,
    byVendor: [{ vendor: 'Vendor A', claims: 1, cost: 84000 }],
  },
  handover: {
    basis: enough(64, 20),
    crossed: 12,
    stayed: 52,
    medianCrossedHours: 6.5,
    medianStayedHours: 2.5,
    handoverWaitHours: 6.1,
    ticketIds: [],
  },
  dataHealth: {
    basis: enough(64, 10),
    gaps: [
      {
        key: 'failure-codes',
        label: 'failure codes on closed breakdowns',
        rows: 64,
        missing: 12,
        share: 0.188,
        ticketIds: [],
      },
      {
        key: 'wait-reason',
        label: 'a reason on each wait',
        rows: 31,
        missing: 2,
        share: 0.065,
        ticketIds: [],
      },
    ],
  },
  inbox: [
    {
      id: 'bounce-back:r2',
      kind: 'bounce-back',
      tone: 'loss',
      entities: [{ kind: 'machine', id: M(1), label: 'TC-12' }],
      title: 'Broke again 4 days after its Coolant leak fix',
      why: 'Fixed on 28-11-2026, down again on 02-12-2026 for the same fault.',
      size: { hoursMonth: 3.5, rupeesYear: null },
      action: { label: 'Open the machine', destination: `/analytics/machines/${M(1)}` },
      owner: null,
      status: 'open',
      source: 'insights.first-fix',
    },
  ],
};

const thinBasis = (needed: number): Basis => enough(3, needed);

/** The first weeks on the floor: every insight with a basis has too few rows; the rest have none. */
export const thinFixture: Insights = {
  ...insightsFixture,
  downtimeSplit: { ...insightsFixture.downtimeSplit, basis: thinBasis(20) },
  waits: { ...insightsFixture.waits, basis: thinBasis(10) },
  firstFix: { ...insightsFixture.firstFix, basis: thinBasis(30), heldRate30: null },
  responseHours: { ...insightsFixture.responseHours, basis: thinBasis(30) },
  reliabilityAdvice: {},
  coverage: { ...insightsFixture.coverage, basis: thinBasis(30) },
  pmEffect: { ...insightsFixture.pmEffect, basis: thinBasis(20) },
  failureModes: { ...insightsFixture.failureModes, basis: thinBasis(20) },
  pmDrift: { ...insightsFixture.pmDrift, basis: thinBasis(10) },
  changes: [],
  coverClaims: { ...insightsFixture.coverClaims, basis: thinBasis(5) },
  handover: { ...insightsFixture.handover, basis: thinBasis(20) },
  dataHealth: { ...insightsFixture.dataHealth, basis: thinBasis(10) },
  inbox: [],
};
