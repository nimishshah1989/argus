import { describe, expect, it } from 'vitest';
import type { EngineData, MachineRow, PmDateRow, PmPlanRow } from '@uptimo/domain';
import { exportDataFor } from '../src/modules/reports/export-data.js';

/**
 * The workbook's PM Plan sheet prints the plant's stored PM dates, one row per date, as Bhavin's sheet does (ADR 0249).
 * The old rule worked one date per machine out of the interval, so on Cosmos only 3 of 132 dates matched his 21 Dec
 * file. Made-up machines and dates only.
 */

const machine = (id: string, code: string): MachineRow =>
  ({ id, code, category: 'VMC', status: 'active' }) as unknown as MachineRow;

const plan = (id: string, machineId: string): PmPlanRow => ({
  id,
  machineId,
  category: null,
  intervalDays: 182,
  createdAt: '2026-01-01T00:00:00Z',
  lastDoneOn: '2026-06-01',
  active: true,
  updatedAt: '2026-01-01T00:00:00Z',
});

const date = (
  id: string,
  machineId: string,
  plannedOn: string,
  extra: Partial<PmDateRow> & Pick<PmDateRow, 'state'>,
): PmDateRow => ({
  id,
  planId: 'plan-a',
  machineId,
  plannedOn,
  source: 'plan',
  doneOn: null,
  ticketId: null,
  ...extra,
});

function sheetRows(data: Partial<EngineData>) {
  const engine = {
    timeZone: 'Asia/Kolkata',
    machines: [],
    moves: [],
    tickets: [],
    tasks: [],
    reports: [],
    people: [],
    lists: {},
    ...data,
  } as EngineData;
  return exportDataFor({
    data: engine,
    profile: {} as never,
    tenant: 'plant-a',
    asOf: '2026-12-21',
  }).pmPlan;
}

describe('PM Plan sheet rows', () => {
  it('prints every stored date of a machine, with its source and done day, and never the interval guess', () => {
    const rows = sheetRows({
      machines: [machine('m-1', 'VC-50')],
      pmPlans: [plan('plan-a', 'm-1')],
      pmDates: [
        date('d-1', 'm-1', '2026-06-01', { state: 'done', doneOn: '2026-06-03' }),
        date('d-2', 'm-1', '2026-12-10', { state: 'missed', source: 'rule' }),
        date('d-3', 'm-1', '2027-06-10', { state: 'proposed', source: 'manual' }),
      ],
    });
    expect(rows).toEqual([
      { id: 'd-1', machineId: 'VC-50', date: '2026-06-01', source: 'plan', done: '2026-06-03' },
      { id: 'd-2', machineId: 'VC-50', date: '2026-12-10', source: 'rule', done: null },
      { id: 'd-3', machineId: 'VC-50', date: '2027-06-10', source: 'manual', done: null },
    ]);
    // 2026-06-01 + 182 days would be 2026-11-30: that date is not on the sheet.
    expect(rows?.map((row) => row.date)).not.toContain('2026-11-30');
  });

  it('leaves out a cancelled date and a date of a machine the plant does not list', () => {
    const rows = sheetRows({
      machines: [machine('m-1', 'VC-50')],
      pmPlans: [plan('plan-a', 'm-1')],
      pmDates: [
        date('d-1', 'm-1', '2027-01-05', { state: 'cancelled' }),
        date('d-2', 'm-1', '2027-01-12', { state: 'confirmed' }),
        date('d-3', 'm-gone', '2027-01-12', { state: 'proposed' }),
      ],
    });
    expect(rows?.map((row) => row.id)).toEqual(['d-2']);
  });

  it("falls back to the plan's next due only for a machine with no stored date at all", () => {
    const rows = sheetRows({
      machines: [machine('m-1', 'VC-50'), machine('m-2', 'TC-3')],
      pmPlans: [plan('plan-a', 'm-1'), plan('plan-b', 'm-2')],
      pmDates: [date('d-1', 'm-1', '2027-01-12', { state: 'proposed' })],
    });
    expect(rows).toEqual([
      { id: 'd-1', machineId: 'VC-50', date: '2027-01-12', source: 'plan', done: null },
      { id: 'plan-b', machineId: 'TC-3', date: '2026-11-30', source: 'plan', done: '2026-06-01' },
    ]);
  });
});
