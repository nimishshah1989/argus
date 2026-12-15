import { describe, expect, it } from 'vitest';
import type { EngineData } from '@uptimo/domain';
import { buildAuditPack, type PackInput } from './build.js';
import { auditPackSheets } from './workbook.js';

const data = {
  machines: [],
  tickets: [],
  tasks: [],
  reports: [],
  people: [],
  lists: {},
  pmPlans: [],
  legal: [],
} as unknown as EngineData;

const input = (spares: PackInput['spares']): PackInput => ({
  tenant: 'Test Plant',
  from: '2026-04-01',
  to: '2026-04-30',
  generatedOn: '2026-05-02',
  generatedBy: 'Admin',
  data,
  profile: { prodHrsPerDay: 10, workDaysPerYear: 300 },
  forms: { spares: { formNo: 'F-09', revision: 'A' } },
  pmReports: [],
  changes: [],
  spares,
});

const spare = (code: string, extra: object = {}) => ({
  code,
  name: `Part ${code}`,
  unit: 'nos',
  minQty: 2,
  stockNow: 5,
  fileAsOf: '2026-04-20T00:00:00.000Z',
  low: false,
  ...extra,
});

describe('critical spares register', () => {
  it('lists each critical spare with its status, sorted by code', () => {
    const pack = buildAuditPack(
      input([
        spare('B2'),
        spare('A1', { stockNow: 1, low: true }),
        spare('C3', { stockNow: null }),
      ]),
    );
    const reg = pack.registers.find((r) => r.id === 'spares')!;
    expect(reg.rows.map((r) => [r[0], r[6]])).toEqual([
      ['A1', 'Below minimum'],
      ['B2', 'In stock'],
      ['C3', 'No stock figure'],
    ]);
    expect(reg.rows[0]?.[5]).toBe('2026-04-20');
    expect(reg.gaps).toEqual(['1 critical spare has no stock figure from a stock file']);
    expect(reg.summary.join(' ')).toContain('1 critical spare is below the minimum');
  });

  it('prints gaps, not blanks, when nothing is marked critical or a minimum is missing', () => {
    const none = buildAuditPack(input([])).registers.find((r) => r.id === 'spares')!;
    expect(none.gaps).toEqual(['No spare is marked critical']);
    const noMin = buildAuditPack(input([spare('A1', { minQty: null })])).registers.find(
      (r) => r.id === 'spares',
    )!;
    expect(noMin.gaps).toEqual(['1 critical spare has no minimum set']);
  });

  it('no longer lists spares among the things not in the pack', () => {
    const pack = buildAuditPack(input([]));
    expect(pack.notIncluded.join(' ')).not.toContain('spares register');
  });
});

describe('audit pack workbook', () => {
  const sheets = auditPackSheets(buildAuditPack(input([spare('A1')])));

  it('has a cover and one sheet per register, each name short enough for Excel', () => {
    expect(sheets).toHaveLength(9);
    expect(sheets[0]?.name).toBe('Cover');
    for (const s of sheets) {
      expect(s.name.length).toBeLessThanOrEqual(31);
      expect(s.name).not.toMatch(/[[\]:*?/\\]/);
    }
    expect(new Set(sheets.map((s) => s.name)).size).toBe(sheets.length);
  });

  it('heads a register sheet with its form and prints NOT SET for what is missing', () => {
    const sheet = sheets.find((s) => s.name === 'Critical spares')!;
    expect(sheet.rows[2]).toEqual([
      'Form no.',
      'F-09',
      'Revision',
      'A',
      'Revision date',
      'NOT SET',
    ]);
    expect(sheet.rows[3]).toEqual(['Prepared by', 'NOT SET', 'Approved by', 'NOT SET']);
    expect(sheet.rows[5]?.[0]).toBe('Code');
    expect(sheet.rows[6]?.[0]).toBe('A1');
  });
});
