import { DEFAULT_PROFILE } from '@uptimo/shared';
import { describe, expect, it } from 'vitest';
import {
  run,
  type EngineData,
  type MachineRow,
  type ReportRow,
  type TicketRow,
} from '../src/index.js';

/**
 * The breakdown-free hero's area (ADR 0147): the same count on each of the last 30 plant days, ending on the
 * headline, and the best day of the last 365.
 */

const machine = (id: string): MachineRow => ({
  id,
  code: id.toUpperCase(),
  segment: 'CNC',
  category: 'Turning Center',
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

const ticket = (machineId: string, day: string): TicketRow => ({
  id: `t-${machineId}-${day}`,
  ref: `BD-${machineId}`,
  kind: 'stopped',
  status: 'closed',
  machineId,
  reportedAt: `${day}T04:00:00.000Z`,
  closedAt: `${day}T06:00:00.000Z`,
  source: 'history',
  downtimeMin: 120,
  repairMin: 90,
  workType: null,
});

const report = (machineId: string, day: string): ReportRow => ({
  id: `r-${machineId}-${day}`,
  ticketId: `t-${machineId}-${day}`,
  machineId,
  date: day,
  shift: 'A',
  problem: 'Spindle alarm',
  downtimeMin: 120,
  responseMin: 10,
  repairMin: 90,
  category: null,
  maintCode: null,
  spareUsed: null,
  rootCause: null,
  doneBy: [],
  supportedBy: [],
});

type Breakdown = [machineId: string, day: string];
const data = (breakdowns: Breakdown[]): EngineData => ({
  timeZone: 'Asia/Kolkata',
  machines: ['m1', 'm2', 'm3', 'm4'].map(machine),
  moves: [],
  tickets: breakdowns.map(([m, d]) => ticket(m, d)),
  tasks: [],
  reports: breakdowns.map(([m, d]) => report(m, d)),
  people: [],
  lists: {},
});

type Trend = {
  runningClean: number;
  inService: number;
  days: number[];
  record: number;
  recordDay: string;
};
const trendOf = (input: EngineData, asOf = '2026-12-31'): Trend =>
  run(input, asOf, DEFAULT_PROFILE).figures.find((f) => f.key === 'dashboard.breakdown-free')
    ?.value as unknown as Trend;

describe('the breakdown-free trend', () => {
  it('holds 30 days, oldest first, ending on the headline count', () => {
    const trend = trendOf(data([['m1', '2026-12-20']]));
    expect(trend.days).toHaveLength(30);
    expect(trend.days.at(-1)).toBe(trend.runningClean);
    expect(trend.runningClean).toBe(3);
  });

  it('counts a machine dirty from its breakdown day for 30 days, and clean before it', () => {
    const trend = trendOf(data([['m1', '2026-12-20']]));
    // 2026-12-02 is the first day of the 30; m1 broke on the 20th (index 18), so 4 clean before it, 3 from it on.
    expect(trend.days.slice(0, 18)).toEqual(new Array(18).fill(4));
    expect(trend.days.slice(18)).toEqual(new Array(12).fill(3));
  });

  it('frees a machine again 30 days after its breakdown', () => {
    const trend = trendOf(data([['m1', '2026-11-15']]));
    // Dirty through 14 Dec, clean from 15 Dec (index 13).
    expect(trend.days.slice(0, 13)).toEqual(new Array(13).fill(3));
    expect(trend.days.slice(13)).toEqual(new Array(17).fill(4));
  });

  it('names the best day of the last 365 as the record, the latest day it was reached', () => {
    const trend = trendOf(
      data([
        ['m2', '2026-01-05'],
        ['m1', '2026-12-20'],
      ]),
    );
    expect(trend.record).toBe(4);
    expect(trend.recordDay).toBe('2026-12-19');
  });

  it('leaves out the days before 30 days after the first logged breakdown, when nothing was logged yet', () => {
    const trend = trendOf(data([['m1', '2026-12-20']]));
    expect(trend.record).toBe(3);
    expect(trend.recordDay).toBe('2026-12-31');
  });
});
