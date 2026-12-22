import { describe, expect, it } from 'vitest';
import type { MachineModel, SpecKey } from '@uptimo/shared/machine-specs';
import { capacityOf, covers, fitOf, sizeOf, type Part } from '../src/capacity/index.js';
import type { EngineData, MachineRow, ReportRow, TicketRow } from '../src/index.js';

/** ADR 0280: sizes from confirmed specs, backups of the same kind, hours lost by size. Made-up models only. */

const AT = '2026-12-01T00:00:00.000Z';
function model(
  name: string,
  envelope: 'table' | 'turning',
  values: Partial<Record<SpecKey, number | string>>,
): MachineModel {
  const specs = Object.fromEntries(
    Object.entries(values).map(([key, value]) => [
      key,
      { value, confirmedBy: null, confirmedAt: AT, source: null },
    ]),
  );
  return {
    key: name.replace(/[\s-]/g, '').toUpperCase(),
    name,
    make: null,
    envelope,
    aliases: [],
    specs,
    updatedAt: AT,
  };
}

const SMALL = model('VX-800', 'table', {
  xTravel: 800,
  yTravel: 500,
  tableLoad: 600,
  tableLength: 1000,
  tableWidth: 500,
});
const MID = model('VX-1100', 'table', {
  xTravel: 1100,
  yTravel: 650,
  tableLoad: 1000,
  spindleToTable: 750,
});
const BIG = model('VX-1600', 'table', {
  xTravel: 1600,
  yTravel: 800,
  tableLoad: 2000,
  spindleToTable: 950,
});
const LATHE = model('TL-300', 'turning', { turningDiameter: 300, turningLength: 500 });
const PART_ONLY = model('VX-540', 'table', { xTravel: 540 });

function machine(
  id: string,
  code: string,
  modelName: string | null,
  more: Partial<MachineRow> = {},
): MachineRow {
  return {
    id,
    code,
    segment: 'CNC',
    category: 'VMC',
    cell: null,
    location: null,
    make: null,
    model: modelName,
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
    ...more,
  };
}

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const MACHINES = [
  machine(id(1), 'V-01', 'VX 800'),
  machine(id(2), 'V-02', 'vx-800'),
  machine(id(3), 'V-03', 'VX1100'),
  machine(id(4), 'V-04', 'VX-1600'),
  machine(id(5), 'V-05', 'VX-540'),
  machine(id(6), 'V-06', null),
  machine(id(7), 'T-01', 'TL-300', { category: 'Lathe' }),
  machine(id(8), 'H-01', 'VX-1600', { category: 'HMC' }),
  machine(id(9), 'V-09', 'VX-800', { status: 'scrapped' }),
];

function ticket(
  n: number,
  machineId: string,
  status: TicketRow['status'],
  reportedAt = AT,
): TicketRow {
  return {
    id: id(100 + n),
    ref: `BD-${n}`,
    kind: 'stopped',
    status,
    machineId,
    reportedAt,
    closedAt: null,
    source: 'live',
    downtimeMin: null,
    repairMin: null,
    workType: null,
  } as TicketRow;
}
function report(n: number, hours: number, maintCode: string | null = null): ReportRow {
  return {
    id: `r${n}`,
    ticketId: id(103),
    machineId: id(3),
    date: '2026-11-15',
    shift: '1',
    problem: 'x',
    downtimeMin: hours * 60,
    responseMin: null,
    repairMin: null,
    category: null,
    maintCode,
    spareUsed: null,
    rootCause: null,
    doneBy: [],
    supportedBy: [],
  } as ReportRow;
}

const TICKETS = [
  ticket(1, id(4), 'open'),
  ticket(2, id(1), 'working', '2026-11-30T00:00:00.000Z'),
  ticket(3, id(3), 'closed'),
  ticket(4, id(6), 'open'),
];
const DATA = {
  timeZone: 'Asia/Kolkata',
  machines: MACHINES,
  moves: [],
  tickets: TICKETS,
  tasks: [],
  people: [],
  lists: {},
  reports: [report(1, 6), report(2, 2, 'PM'), report(3, 5, 'NO DT')],
} as EngineData;

const capacity = () =>
  capacityOf({
    data: DATA,
    models: [SMALL, MID, BIG, LATHE, PART_ONLY],
    annualHours: 6000,
    period: { from: '2026-11-01', to: '2026-11-30' },
  });

describe('sizes from confirmed specs', () => {
  it('needs travel and load on a table, diameter and length turning; never guesses', () => {
    expect(sizeOf(SMALL)).toEqual({ envelope: 'table', x: 800, y: 500, load: 600, height: null });
    expect(sizeOf(LATHE)).toEqual({
      envelope: 'turning',
      diameter: 300,
      length: 500,
      weight: null,
    });
    expect(sizeOf(PART_ONLY)).toBeNull();
  });

  it('a bigger machine covers a smaller one, never the other way or across envelopes', () => {
    expect(covers(sizeOf(BIG)!, sizeOf(SMALL)!)).toBe(true);
    expect(covers(sizeOf(SMALL)!, sizeOf(BIG)!)).toBe(false);
    expect(covers(sizeOf(BIG)!, sizeOf(LATHE)!)).toBe(false);
  });
});

describe('a part against a model', () => {
  const block = (length: number, width: number, height: number, weight: number): Part => ({
    shape: 'block',
    length,
    width,
    height,
    weight,
  });
  it('fits inside the travel and under the load and height', () => {
    expect(fitOf(MID, block(900, 600, 400, 800))).toEqual({ verdict: 'fits', reasons: [] });
  });
  it('turned sideways when it is wider than long', () => {
    expect(fitOf(MID, block(600, 900, 400, 800)).verdict).toBe('fits');
  });
  it('asks to check a part on the table but longer than the travel, and a height the sheet does not give', () => {
    expect(fitOf(SMALL, block(950, 450, 300, 100))).toEqual({
      verdict: 'check',
      reasons: ['overTravel', 'heightUnchecked'],
    });
  });
  it('says no to too heavy, too long, too tall', () => {
    expect(fitOf(MID, block(900, 600, 400, 1200)).reasons).toEqual(['tooHeavy']);
    expect(fitOf(MID, block(1300, 600, 400, 100)).reasons).toEqual(['tooLong']);
    expect(fitOf(MID, block(900, 600, 800, 100)).reasons).toEqual(['tooTall']);
  });
  it('a block is never turned; a round part turns when diameter and length fit', () => {
    expect(fitOf(LATHE, block(100, 100, 100, 1)).reasons).toEqual(['notRound']);
    expect(fitOf(LATHE, { shape: 'round', diameter: 250, length: 400, weight: 30 })).toEqual({
      verdict: 'check',
      reasons: ['weightUnchecked'],
    });
  });
  it('says unknown, not no, when the specs are missing', () => {
    expect(fitOf(PART_ONLY, block(100, 100, 100, 1))).toEqual({
      verdict: 'unknown',
      reasons: ['specsMissing'],
    });
  });
});

describe('the fleet by size', () => {
  it('matches model names however they are typed, and leaves scrapped machines out', () => {
    const { machines } = capacity();
    expect(machines.map((m) => [m.code, m.modelKey])).toEqual([
      ['V-01', 'VX800'],
      ['V-02', 'VX800'],
      ['V-03', 'VX1100'],
      ['V-04', 'VX1600'],
      ['V-05', 'VX540'],
      ['V-06', null],
      ['T-01', 'TL300'],
      ['H-01', 'VX1600'],
    ]);
  });

  it('lists each kind largest first; the machines able to take a size are that kind and that big or bigger', () => {
    const vmc = capacity().steps.filter((s) => s.category === 'VMC');
    expect(vmc.map((s) => [s.models, s.machineIds.length, s.ableIds.length])).toEqual([
      [['VX-1600'], 1, 1],
      [['VX-1100'], 1, 2],
      [['VX-800'], 2, 4],
    ]);
    // The HMC of the same model is another kind: it never counts as a VMC backup.
    expect(capacity().steps.find((s) => s.category === 'HMC')?.ableIds).toEqual([id(8)]);
  });

  it('counts breakdown and PM hours apart, a no-downtime entry as none, against the hours available', () => {
    const mid = capacity().steps.find((s) => s.models[0] === 'VX-1100')!;
    expect([mid.breakdownHours, mid.pmHours]).toEqual([6, 2]);
    expect(mid.availableHours).toBe(500);
  });

  it('ranks open breakdowns by how few running machines could take their work', () => {
    const { stopped } = capacity();
    expect(stopped.map((s) => [s.ref, s.backupIds])).toEqual([
      ['BD-1', []],
      ['BD-2', [id(2), id(3)]],
      ['BD-4', null],
    ]);
  });
});
