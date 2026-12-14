import { describe, expect, it } from 'vitest';
import { readWorkbook } from '../../../tools/answer-key/xlsx.js';
import { parseArgs } from '../../../tools/cutover-import.js';
import {
  nothingToAdd,
  phoneTickets,
  planCutover,
  reportLines,
  typedExport,
  type Held,
} from '../src/seed/cutover-plan.js';
import { isoDate, readTable } from '../src/seed/cutover-sheets.js';
import { writeFixtureWorkbook } from './cutover-fixture.js';

/** The made-up workbook, written as a real .xlsx and read back the way `pnpm cutover:import` reads the export. */
const grids = readWorkbook(writeFixtureWorkbook());

const machine = (code: string, cell: string | null, location = '841-A') => ({
  code,
  cell,
  location,
});
const EMPTY: Held = { machines: [], moves: [], sourceRefs: new Set(), tickets: new Map() };
/** A plant that holds the old machines, one cell move, two typed rows and two of the phone tickets (one still open). */
const PLANT: Held = {
  machines: [
    machine('TC-3', '7'),
    machine('VC-6', '4'),
    machine('TMC-2', '2'),
    machine('BS-01', '6', '486'),
    machine('HTP-1', '6', '486'),
    machine('DG-1', null, '434'),
    machine('COMP.-01', '6', '486'),
    machine('OLD-1', '1'),
  ],
  moves: [{ code: 'VC-6', day: '2026-08-03', fromCell: '4', toCell: '2' }],
  sourceRefs: new Set(['bd_fix0001', 'bd_fix0002', 'bd_live_fix05']),
  tickets: new Map([
    ['BD-90001', 'closed'],
    ['BD-90002', 'closed'],
    ['BD-90003', 'closed'],
    ['BD-0702', 'working'],
  ]),
};

describe('cutover plan on the made-up workbook', () => {
  it('finds every tab by its header row, under the title rows', () => {
    expect(readTable(grids, 'cnc')).toHaveLength(5);
    expect(readTable(grids, 'pmPlan')?.[2]).toMatchObject({
      'Machine ID': 'TMC-2',
      'Plan date': '2026-03-09',
      'Done date': '2026-03-11',
    });
    expect(readTable({}, 'cnc')).toBeNull();
    expect(isoDate('03-08-2026')).toBe('2026-08-03');
    expect(isoDate('31-02-2026')).toBeNull();
  });

  it('prints the exact counts against an empty plant', () => {
    expect(reportLines(planCutover(grids, EMPTY))).toEqual([
      'sheet CNC Machine Master: 5 rows',
      'sheet Conventional Machines: 1 rows',
      'sheet Process Machines: 1 rows',
      'sheet DG Sets: 1 rows',
      'sheet Utilities: 1 rows',
      'sheet Breakdown Log: 12 rows',
      'sheet Cell Change Log: 4 rows',
      'sheet PM Plan: 3 rows',
      'sheet PM Reports: 1 rows',
      'sheet AMC & Warranty: 1 rows',
      'sheet Legal Compliance: 1 rows',
      'sheet Why-Why Analysis: 0 rows',
      'machines: 9 in the workbook; 0 already held; 9 to add (TC-3, VC-6, TMC-2, TC-91, VC-91, BS-01, HTP-1, DG-1, COMP.-01)',
      'machines whose cell or location differs from the workbook (not edited): 0',
      'machines on the plant but not in the workbook: 0',
      'machine codes repeated in the workbook: 0',
      'cell moves: 4 in the workbook; 0 already held; 2 to add; 1 unreadable (cellchg_fix3); 1 listed twice',
      'typed breakdown rows: 7 in the workbook; 0 already held; 5 to add; 1 name no machine (bd_fix0006); ' +
        '1 with an unreadable date or shift (bd_fix00012)',
      'phone breakdown rows: 5 rows = 4 tickets; 0 already held; 4 to add; 0 name no machine; ' +
        '0 with an unreadable date or shift',
      'phone tickets with two or more rows: 1 (BD-0701)',
      'phone log rows not loaded because their ticket already has its one report: 1',
      "phone tickets whose follow-up minutes are not carried (they need the ticket's events): 1",
      'phone tickets open here but closed in the workbook (not edited): 0',
      'not loaded by this command: PM Plan and PM Reports (the PM importer), AMC & Warranty, Legal Compliance, ' +
        'Why-Why Analysis, Settings, App Settings, Analytics 1-4',
    ]);
  });

  it('adds only what a plant lacks, and never edits what it holds', () => {
    const plan = planCutover(grids, PLANT);
    expect(plan.machines.add.map((m) => m.code)).toEqual(['TC-91', 'VC-91']);
    expect(plan.machines.cells).toEqual([{ code: 'VC-6', cell: '2', location: '841-A' }]);
    expect(plan.machines.extra).toEqual(['OLD-1']);
    expect(plan.moves).toMatchObject({
      inExport: 4,
      held: 1,
      unreadable: ['cellchg_fix3'],
      repeated: 1,
    });
    expect(plan.moves.add.map((m) => m.recordId)).toEqual(['cellchg_fix2']);
    expect(plan.typed).toMatchObject({
      rows: 7,
      held: 2,
      unknownMachine: ['bd_fix0006'],
      unreadable: ['bd_fix00012'],
    });
    expect(plan.typed.add.map((r) => r.recordId)).toEqual([
      'bd_fix0003',
      'bd_fix0004',
      'bd_fix0005',
    ]);
    // BD-0702 is held by its number and BD-0704 by its record id; BD-0702 is open here, so it is listed as stale.
    expect(plan.phone).toMatchObject({
      rows: 5,
      tickets: 4,
      held: 2,
      stale: ['BD-0702'],
      extraRows: 1,
    });
    expect(plan.phone.add.map((r) => r.ticketNo)).toEqual(['BD-0701', 'BD-0703']);
    expect(nothingToAdd(plan)).toBe(false);
  });

  it('keeps his numbers: record ids, BD numbers and minutes, and steps around a number already taken', () => {
    const plan = planCutover(grids, PLANT);
    const typed = typedExport(plan, PLANT).tickets as Array<Record<string, unknown>>;
    // srNo 3 would be BD-90003, which the plant already uses: the row takes the next free number.
    expect(typed.map((t) => [t.legacyId, t.ref])).toEqual([
      ['bd_fix0003', 'BD-90004'],
      ['bd_fix0004', 'BD-90005'],
      ['bd_fix0005', 'BD-90006'],
    ]);
    const [first] = phoneTickets(plan, PLANT).tickets as Array<{
      ref: string;
      legacyId: string;
      entryType: string;
      reports: Array<Record<string, unknown>>;
      storedFigures: Record<string, unknown>;
    }>;
    expect(first).toMatchObject({
      ref: 'BD-0701',
      legacyId: 'bd_live_fix01',
      entryType: 'pastBreakdown',
    });
    expect(first?.reports).toHaveLength(1);
    expect(first?.reports[0]).toMatchObject({
      date: '2026-11-05',
      shiftCode: '2',
      downtimeMin: 40,
      responseMin: 6,
      repairMin: 34,
      spareUsed: 'Belt',
      doneBy: ['Navya S'],
      supportedBy: ['Ojas M'],
    });
    expect(first?.storedFigures).toMatchObject({ responseMin: 6, repairMin: 34, followMin: null });
  });

  it('leaves out a phone ticket whose row has an unreadable shift, and names it', () => {
    const log = (grids['Breakdown Log'] ?? []).map((row) => [...row]);
    const header = log.find((row) => row.includes('Record ID') && row.includes('Shift')) ?? [];
    const last = log.find((row) => row.includes('BD-0704')) ?? [];
    last[header.indexOf('Shift')] = 'night';
    const plan = planCutover({ ...grids, 'Breakdown Log': log }, EMPTY);
    expect(plan.phone.unreadable).toHaveLength(1);
    expect(plan.phone.add.map((r) => r.ticketNo)).toEqual(['BD-0701', 'BD-0702', 'BD-0703']);
    expect(reportLines(plan)).toContain(
      'phone breakdown rows: 5 rows = 4 tickets; 0 already held; 3 to add; 0 name no machine; ' +
        `1 with an unreadable date or shift (${plan.phone.unreadable[0]})`,
    );
    expect(() => phoneTickets(plan, EMPTY)).not.toThrow();
  });

  it('has nothing to add once the plant holds everything', () => {
    const all = planCutover(grids, EMPTY);
    const held: Held = {
      machines: [...all.machines.add],
      moves: all.moves.add.map((m) => ({
        code: m.machineId,
        day: m.date as string,
        fromCell: m.fromCell,
        toCell: m.toCell,
      })),
      sourceRefs: new Set(all.typed.add.map((r) => r.recordId)),
      tickets: new Map(all.phone.add.map((r) => [r.ticketNo, 'closed'])),
    };
    const again = planCutover(grids, held);
    expect(nothingToAdd(again)).toBe(true);
    expect(again.typed.unknownMachine).toEqual(['bd_fix0006']);
  });
});

describe('cutover:import arguments', () => {
  it('is a dry run unless --apply is given', () => {
    expect(parseArgs(['x.xlsx', '--tenant', 'cosmos'])).toEqual({
      file: 'x.xlsx',
      tenant: 'cosmos',
      apply: false,
      allowRemote: false,
      productionConfirm: false,
    });
    expect(parseArgs(['--tenant', 'cosmos', 'x.xlsx', '--apply']).apply).toBe(true);
  });

  it('refuses a missing file, a missing tenant and an unknown flag', () => {
    expect(() => parseArgs(['--tenant', 'cosmos'])).toThrow(/usage/);
    expect(() => parseArgs(['x.xlsx'])).toThrow(/usage/);
    expect(() => parseArgs(['x.xlsx', '--tenant', 'cosmos', '--force'])).toThrow(/unknown flag/);
  });
});
