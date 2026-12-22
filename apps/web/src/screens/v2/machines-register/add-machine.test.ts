import { describe, expect, it } from 'vitest';
import { addMachineBody, addMachineFields, kindOf, listsFor } from './add-machine.js';

const t = (key: string) => key;
const item = (list: string, label: string, active = true) => ({ list, code: label, label, active });
const config = {
  machines: [
    { segment_id: 's-cnc', category: 'VMC', cell: 'Cell 316' },
    { segment_id: 's-cnc', category: 'Turning Center', cell: null },
    { segment_id: 's-conv', category: 'Lathe', cell: 'Cell 2' },
  ],
  lists: {
    location: [item('location', 'Plant 1'), item('location', 'Old shed', false)],
    cell: [item('cell', 'Cell 1')],
  },
} as never;

/** Bhaven's review row 36 (22 Dec): Add machine works as the old platform's, by kind, with picks from the setup. */
describe('Add machine by kind (Bhaven review row 36)', () => {
  it('maps the registers to the old picker’s three forms', () => {
    expect(['CNC', 'Robots', 'robot'].map(kindOf)).toEqual(['cnc', 'cnc', 'cnc']);
    expect(['DG', 'dg'].map(kindOf)).toEqual(['dg', 'dg']);
    expect(['Conventional', 'Process', 'Utilities', 'Other'].map(kindOf)).toEqual([
      'general',
      'general',
      'general',
      'general',
    ]);
  });

  it('takes categories from the register’s machines and places from Settings, active only', () => {
    expect(listsFor(config, 's-cnc')).toEqual({
      categories: ['Turning Center', 'VMC'],
      locations: ['Plant 1'],
      cells: ['Cell 1', 'Cell 2', 'Cell 316'],
    });
  });

  it('gives a CNC machine the old CNC form, with the controller, asset code and conveyor', () => {
    const fields = addMachineFields(t, 'cnc', listsFor(config, 's-cnc'));
    expect(fields.map((f) => f.name)).toEqual([
      'category',
      'categoryNew',
      'code',
      'make',
      'model',
      'serial',
      'controller',
      'controllerModel',
      'controllerSerial',
      'year',
      'purchasedOn',
      'powerKw',
      'efficiency',
      'location',
      'cell',
      'assetCode',
      'conveyor',
      'lengthMm',
      'widthMm',
    ]);
    const by = Object.fromEntries(fields.map((f) => [f.name, f]));
    expect(by.category).toMatchObject({
      kind: 'choice',
      choices: [{ value: 'Turning Center' }, { value: 'VMC' }],
    });
    expect(by.location).toMatchObject({ kind: 'choice', required: true });
    expect(by.cell).toMatchObject({ kind: 'choice', required: true });
    expect(by.conveyor).toMatchObject({
      kind: 'choice',
      choices: [{ value: 'L' }, { value: 'R' }],
    });
    expect(by.purchasedOn).toMatchObject({ kind: 'date' });
    expect(fields.filter((f) => f.required).map((f) => f.name)).toEqual([
      'code',
      'location',
      'cell',
    ]);
  });

  it('gives a DG set its capacity, no power, controller or category', () => {
    const names = addMachineFields(t, 'dg', listsFor(config, 's-dg')).map((f) => f.name);
    expect(names).toContain('capacityKva');
    for (const gone of ['powerKw', 'controller', 'category', 'conveyor'])
      expect(names).not.toContain(gone);
  });

  it('gives conventional, process and utility machines the plain nameplate', () => {
    const names = addMachineFields(t, 'general', listsFor(config, 's-conv')).map((f) => f.name);
    expect(names).toEqual([
      'code',
      'category',
      'categoryNew',
      'make',
      'model',
      'serial',
      'year',
      'purchasedOn',
      'powerKw',
      'efficiency',
      'location',
      'cell',
      'lengthMm',
      'widthMm',
    ]);
  });

  it('types a place when Settings has no list for it yet', () => {
    const empty = { machines: [], lists: {} } as never;
    const by = Object.fromEntries(
      addMachineFields(t, 'general', listsFor(empty, 'x')).map((f) => [f.name, f]),
    );
    expect(by.location?.kind).toBeUndefined();
    expect(by.category).toBeUndefined();
    expect(by.categoryNew).toBeDefined();
  });

  it('sends the register picked and only what was filled, trimmed; a new category wins', () => {
    expect(addMachineBody({ code: ' VC-60 ', make: '', year: '2026' }, 's-cnc')).toEqual({
      segmentId: 's-cnc',
      code: 'VC-60',
      year: '2026',
    });
    expect(
      addMachineBody({ code: 'VC-61', category: 'VMC', categoryNew: ' 5-axis ' }, 's-cnc'),
    ).toMatchObject({ category: '5-axis' });
  });
});
