// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { factoryMap, mapSegments, mapSheet, NOT_RECORDED } from './factory-map.js';
import type { MachineDrillRow } from '../rows-behind/live.js';

const machine = (code: string, segment: string, location: string | null, cell: string | null) =>
  ({
    id: code,
    code,
    segment,
    category: 'VMC',
    cell,
    location,
    make: 'Maker A',
    model: 'V-500',
    serial: 'S1',
    controller: 'Fanuc',
    controllerModel: null,
    controllerSerial: null,
    year: 2020,
    purchasedOn: null,
    powerKw: 12.5,
    capacityKva: null,
    assetCode: null,
    status: 'active',
    criticality: null,
    excludedFromProduction: false,
    metadata: {},
  }) as unknown as MachineDrillRow;

const fleet = [
  machine('VC-10', 'CNC', 'Bay 1', 'Cell 2'),
  machine('VC-2', 'CNC', 'Bay 1', 'Cell 2'),
  machine('VC-1', 'CNC', 'Bay 1', 'Cell 10'),
  machine('LT-1', 'Conventional', 'Bay 2', 'Cell C'),
  machine('AC-1', 'Utility', 'Utility yard', null),
  machine('DG-1', 'DG', null, null),
];
const all = new Set(mapSegments(fleet).map((s) => s.name));

describe('the factory map (Bhaven review row 38)', () => {
  it('offers one toggle per register in the register order, with counts', () => {
    expect(mapSegments(fleet)).toEqual([
      { name: 'CNC', count: 3 },
      { name: 'Conventional', count: 1 },
      { name: 'Utility', count: 1 },
      { name: 'DG', count: 1 },
    ]);
  });

  it('draws company, locations, cells and machines in natural order, an unrecorded place last', () => {
    const map = factoryMap(fleet, all);
    expect(map.count).toBe(6);
    expect(map.locations.map((l) => [l.name, l.count])).toEqual([
      ['Bay 1', 3],
      ['Bay 2', 1],
      ['Utility yard', 1],
      [NOT_RECORDED, 1],
    ]);
    const bay1 = map.locations[0]!;
    expect(bay1.cells.map((c) => [c.name, c.machines.map((m) => m.code)])).toEqual([
      ['Cell 2', ['VC-2', 'VC-10']],
      ['Cell 10', ['VC-1']],
    ]);
    expect(map.locations[2]!.cells[0]!.name).toBe(NOT_RECORDED);
  });

  it('shows only the registers turned on', () => {
    const map = factoryMap(fleet, new Set(['Conventional', 'DG']));
    expect(map.locations.map((l) => l.name)).toEqual(['Bay 2', NOT_RECORDED]);
    expect(factoryMap(fleet, new Set()).count).toBe(0);
  });

  it('downloads the same tree in hierarchy order with the register fields', () => {
    const t = (key: string) => key.replace('review.map.col.', '');
    const sheet = mapSheet(factoryMap(fleet, new Set(['CNC'])), t, 'Plant');
    expect(sheet.rows[0]).toEqual([
      'company',
      'location',
      'cell',
      'machine',
      'register',
      'category',
      'make',
      'model',
      'serial',
      'year',
      'controller',
      'power',
    ]);
    expect(sheet.rows.slice(1).map((r) => r.slice(0, 4))).toEqual([
      ['Plant', 'Bay 1', 'Cell 2', 'VC-2'],
      ['Plant', 'Bay 1', 'Cell 2', 'VC-10'],
      ['Plant', 'Bay 1', 'Cell 10', 'VC-1'],
    ]);
    expect(sheet.rows[1]!.slice(4)).toEqual([
      'CNC',
      'VMC',
      'Maker A',
      'V-500',
      'S1',
      2020,
      'Fanuc',
      12.5,
    ]);
  });
});
