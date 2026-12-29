import { describe, expect, it } from 'vitest';
import type { AssetRegisterReply, PmOccurrenceReply } from '@uptimo/shared';
import { amcTable, legalTable, monthsBetween, pmPlanTable } from './upkeep-records.js';

const t = (key: string) => key;
const c = {
  why: '',
  all: 'All',
  search: '',
  showing: '',
  noResults: '',
  open: '',
} as unknown as Parameters<typeof pmPlanTable>[1]['c'];
const ctx = { t, c };
const M = '00000000-0000-4000-8000-000000000001';
const OTHER = '00000000-0000-4000-8000-000000000002';

const occurrence = (over: Partial<PmOccurrenceReply>): PmOccurrenceReply => ({
  id: '00000000-0000-4000-8000-0000000000a1',
  machineId: M,
  machineCode: 'TC-3',
  cell: 'Cell A',
  planId: '00000000-0000-4000-8000-0000000000b1',
  planTitle: 'CNC lathe quarterly',
  intervalDays: 90,
  lastDoneOn: null,
  plannedOn: '2026-02-10',
  toleranceDays: 7,
  source: 'plan',
  state: 'planned' as PmOccurrenceReply['state'],
  stage: 'proposed',
  notifiedAt: null,
  confirmedAt: null,
  confirmedByPersonId: null,
  lockedAt: null,
  doneOn: null,
  assignments: [],
  ticket: null,
  ...over,
});

const register = (over: Partial<AssetRegisterReply>): AssetRegisterReply => ({
  id: '00000000-0000-4000-8000-0000000000c1',
  kind: 'amc',
  machineId: M,
  vendor: null,
  reference: null,
  startsOn: null,
  endsOn: null,
  dueOn: null,
  leadDays: 30,
  ownerPersonId: null,
  notes: null,
  active: true,
  ...over,
});

const texts = (rows: { text: string }[][]) => rows.map((row) => row.map((cell) => cell.text));

describe("a machine's PM plan, AMC and legal compliance (review rows 44, 45)", () => {
  it('lists PM dates oldest first, with the target day and the job that did it', () => {
    const table = pmPlanTable(
      [
        occurrence({ plannedOn: '2026-05-10', source: 'move' }),
        occurrence({
          plannedOn: '2026-02-10',
          doneOn: '2026-02-12',
          stage: 'done',
          ticket: { id: '00000000-0000-4000-8000-0000000000d1', ref: 'WR-101', status: 'closed' },
        }),
      ],
      ctx,
    );
    expect(table.header.map((h) => h.label)).toEqual([
      'review.upkeep.col.planDate',
      'review.upkeep.col.source',
      'review.upkeep.col.recordId',
      'review.upkeep.col.doneDate',
      'review.upkeep.col.targetDate',
      'review.upkeep.col.shift',
      'review.upkeep.col.routine',
      'review.upkeep.col.stage',
      'review.upkeep.col.report',
    ]);
    expect(texts(table.rows)).toEqual([
      [
        '10-Feb-2026',
        'review.upkeep.source.plan',
        'WR-101',
        '12-Feb-2026',
        '17-Feb-2026',
        '—',
        'CNC lathe quarterly',
        'pmdates.stage.done',
        'review.upkeep.pdf',
      ],
      [
        '10-May-2026',
        'review.upkeep.source.move',
        '—',
        '—',
        '17-May-2026',
        'review.upkeep.shifted',
        'CNC lathe quarterly',
        'pmdates.stage.proposed',
        '—',
      ],
    ]);
  });

  it("gives a done date's PM report a PDF button naming its job, and nothing to a date not done (PM24)", () => {
    const table = pmPlanTable(
      [
        occurrence({
          doneOn: '2026-02-12',
          stage: 'done',
          ticket: { id: '00000000-0000-4000-8000-0000000000d1', ref: 'PM-7', status: 'closed' },
        }),
        occurrence({ plannedOn: '2026-05-10' }),
      ],
      ctx,
    );
    expect(table.rows.map((row) => row.at(-1)?.action)).toEqual([
      'pdf:00000000-0000-4000-8000-0000000000d1',
      undefined,
    ]);
  });

  it('reads the AMC type and the not-renewing flag back from the note, this machine only', () => {
    const rows = [
      register({
        notes: 'AMC (Comprehensive) · not renewing',
        startsOn: '2026-01-01',
        endsOn: '2026-12-31',
        vendor: 'Acme Service',
        reference: 'C-12',
      }),
      register({ kind: 'warranty', notes: null }),
      register({ machineId: OTHER, notes: 'AMC' }),
      register({ kind: 'legal', notes: 'Test of pressure vessel · Form No 11' }),
      register({ notes: 'Removed', active: false }),
    ];
    expect(texts(amcTable(rows, M, ctx).rows)).toEqual([
      ['plant.registers.kind.warranty', '—', '—', '—', '—', '—'],
      [
        'AMC (Comprehensive)',
        '2026-01-01',
        '12',
        '2026-12-31',
        'Acme Service / C-12',
        'review.upkeep.yes',
      ],
    ]);
  });

  it('splits a legal note into the test and its form, with the validity in months', () => {
    const rows = [
      register({
        kind: 'legal',
        notes: 'Test of pressure vessel · Form No 11',
        startsOn: '2026-01-10',
        dueOn: '2028-01-10',
        reference: 'CERT-7',
      }),
      register({ kind: 'calibration', notes: 'Gauge calibration' }),
    ];
    expect(texts(legalTable(rows, M, ctx).rows)).toEqual([
      ['Gauge calibration', '—', '—', '—', '—', '—'],
      ['Test of pressure vessel', 'Form No 11', '2026-01-10', '24', '2028-01-10', 'CERT-7'],
    ]);
  });

  it('counts whole months, a term ending the day before its anniversary included', () => {
    expect(monthsBetween('2026-01-01', '2026-12-31')).toBe(12);
    expect(monthsBetween('2026-01-15', '2027-01-14')).toBe(12);
    expect(monthsBetween('2026-01-10', '2028-01-10')).toBe(24);
    expect(monthsBetween('2026-01-10', null)).toBeNull();
    expect(monthsBetween('2026-03-10', '2026-01-10')).toBeNull();
  });
});
