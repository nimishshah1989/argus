import { describe, expect, it } from 'vitest';
import type { EngineData, ExportPmReport } from '@uptimo/domain';
import { addMonths, buildAuditPack, type PackInput } from './build.js';
import { renderAuditPackHtml } from './html.js';

/**
 * Hand-checked figures. Machine M1 is a CNC machine with 2 breakdowns of 60 and 180 minutes in April 2026; the plant
 * runs 10 hours a day, 300 days a year (3000 hours a year, 250 a month). April: down 4 h, available 250 h,
 * so MTTR = 4/2 = 2 h, MTBF = (250-4)/2 = 123 h, availability = 246/250 = 98.4%.
 */

const M1 = '11111111-1111-4111-8111-111111111111';
const M2 = '22222222-2222-4222-8222-222222222222';
const mk = (id: string, code: string, extra: object = {}) => ({
  id,
  code,
  segment: 'CNC',
  category: 'VMC',
  cell: null,
  location: null,
  make: null,
  model: null,
  controller: null,
  year: null,
  purchasedOn: null,
  powerKw: null,
  capacityKva: null,
  assetCode: null,
  status: 'active',
  criticality: null,
  excludedFromProduction: false,
  metadata: {},
  ...extra,
});
const report = (id: string, date: string, downtimeMin: number, extra: object = {}) => ({
  id,
  ticketId: null,
  machineId: M1,
  date,
  shift: 'A',
  problem: 'Spindle noise',
  downtimeMin,
  responseMin: null,
  repairMin: null,
  category: null,
  maintCode: null,
  spareUsed: null,
  rootCause: null,
  doneBy: [],
  supportedBy: [],
  ...extra,
});

const pm = (id: string, scheduledOn: string, closedAt: string) => ({
  id,
  ref: id,
  kind: 'support',
  status: 'closed',
  machineId: M1,
  reportedAt: '2026-04-01T05:00:00Z',
  closedAt,
  source: 'live',
  downtimeMin: null,
  repairMin: null,
  workType: null,
  raisedChannel: 'pm',
  scheduledOn,
});

const data = {
  timeZone: 'Asia/Kolkata',
  machines: [mk(M1, 'VC-01', { make: 'Makino', criticality: 'A' }), mk(M2, 'VC-02')],
  moves: [],
  tickets: [
    pm('t1', '2026-04-10', '2026-04-12T05:00:00Z'),
    pm('t2', '2026-04-10', '2026-04-29T05:00:00Z'),
  ],
  tasks: [],
  reports: [
    report('r1', '2026-04-03', 60, { rootCause: 'Bearing', correctiveAction: 'Replaced' }),
    report('r2', '2026-04-20', 180),
    report('r3', '2026-03-10', 600),
  ],
  people: [],
  lists: {},
  pmPlans: [
    {
      id: 'p1',
      machineId: M1,
      category: null,
      intervalDays: 30,
      createdAt: '2026-01-01T00:00:00Z',
      lastDoneOn: '2026-04-10',
      active: true,
      updatedAt: '2026-04-10T00:00:00Z',
    },
  ],
} as unknown as EngineData;

const pmDone: ExportPmReport[] = [
  { id: 't1', machineId: 'VC-01', date: '2026-04-12', planDate: '2026-04-10' },
];

const input: PackInput = {
  tenant: 'Test Works',
  from: '2026-04-01',
  to: '2026-04-30',
  generatedOn: '2026-05-02',
  generatedBy: 'Admin',
  data,
  profile: { prodHrsPerDay: 10, workDaysPerYear: 300 },
  forms: { pm: { formNo: 'F-02', revision: '3', preparedBy: 'Maint. head' } },
  pmReports: pmDone,
  changes: [{ at: '2026-04-05 10:00', who: 'Admin', action: 'update', entity: 'setting' }],
};

describe('buildAuditPack', () => {
  const pack = buildAuditPack(input);
  const reg = (id: string) => pack.registers.find((r) => r.id === id)!;

  it('prints MTTR, MTBF and availability from the hand-computed April figures', () => {
    const row = reg('kpis').rows.find((r) => r[0] === 'VC-01')!;
    expect(row.slice(1)).toEqual([2, 4, 250, 2, 123, 98.4]);
  });

  it('leaves a machine with no breakdown blank rather than zero', () => {
    const row = reg('kpis').rows.find((r) => r[0] === 'VC-02')!;
    expect(row.slice(1)).toEqual([0, 0, 250, null, null, 100]);
  });

  it('keeps March out of an April pack but shows it in a two-month trend', () => {
    expect(reg('breakdowns').rows).toHaveLength(2);
    const two = buildAuditPack({ ...input, from: '2026-03-01' });
    expect(two.registers.find((r) => r.id === 'trend')!.rows.map((r) => r[0])).toEqual([
      '2026-03',
      '2026-04',
    ]);
  });

  it('judges PM work orders by the analytics rule: 2 days after schedule is on time, 19 is late (allowed 2 on a 30 day plan)', () => {
    const rows = reg('pm').rows;
    expect(rows.map((r) => r[4])).toEqual(['On time', 'Late']);
    expect(rows.map((r) => r[3])).toEqual([2, 19]);
    expect(reg('pm').figure).toBe(50);
  });

  it('counts a visit closed with no checklist report as done and says the checklist is missing', () => {
    expect(reg('pm').rows.map((r) => r[5])).toEqual(['On file', 'Not on file']);
    expect(reg('pm').gaps).toContain('1 done visit has no checklist report on file');
  });

  it('says what is missing instead of inventing it', () => {
    expect(reg('breakdowns').gaps).toContain('1 breakdown, on any machine, has no root cause');
    expect(reg('machines').gaps).toContain('1 machine has no make');
    expect(reg('pm').gaps).toContain('1 active CNC machine has no PM plan');
    expect(reg('calibration').gaps[0]).toMatch(/No statutory test/);
    expect(reg('machines').headerMissing).toContain('Form no.');
    expect(reg('pm').headerMissing).toEqual(['Revision date', 'Approved by']);
    expect(pack.notIncluded.join(' ')).toContain('Targets for MTTR');
  });

  it('escapes text and shows NOT SET for an empty header field', () => {
    const html = renderAuditPackHtml(buildAuditPack({ ...input, tenant: '<b>X</b>' }));
    expect(html).not.toContain('<b>X</b>');
    expect(html).toContain('NOT SET');
    expect(html).toContain('F-02');
  });

  it('adds months and clamps to the last day', () => {
    expect(addMonths('2026-01-31', 1)).toBe('2026-02-28');
    expect(addMonths('2026-11-15', 3)).toBe('2027-02-15');
  });
});

describe('summary', () => {
  it('compares with the same number of days straight before', async () => {
    const { previousPeriod } = await import('./summary.js');
    expect(previousPeriod('2026-04-01', '2026-04-30')).toEqual({
      from: '2026-03-02',
      to: '2026-03-31',
    });
  });

  it('scores readiness as half header fields, half no gaps, and reads the lead figures', async () => {
    const { summarize } = await import('./summary.js');
    const s = summarize(
      buildAuditPack(input),
      buildAuditPack({ ...input, from: '2026-03-01', to: '2026-03-31' }),
      {},
    );
    // the PM register has 3 of 5 header fields set and a gap: 30. The change log has none set and no gaps: 50.
    expect(s.registers.find((r) => r.id === 'pm')!.ready).toBe(30);
    expect(s.registers.find((r) => r.id === 'changes')!.ready).toBe(50);
    expect(s.figures).toMatchObject({
      pmCompliance: 50,
      breakdowns: 2,
      mttr: 2,
      mtbf: 248,
      availability: 99.2,
    });
    expect(s.previousFigures.breakdowns).toBe(1);
  });
});
