import { describe, expect, it } from 'vitest';
import { addMachineBody, addMachineFields } from './add-machine.js';

const t = (key: string) => key;

describe('Add machine (Bhaven review row 36)', () => {
  it("holds every column of the old export's machine sheets, the ID first and required", () => {
    const fields = addMachineFields(t, [{ id: 's1', name: 'CNC' }]);
    expect(fields.map((f) => f.name)).toEqual([
      'code',
      'segmentId',
      'category',
      'make',
      'model',
      'serial',
      'controller',
      'controllerModel',
      'controllerSerial',
      'year',
      'purchasedOn',
      'powerKw',
      'capacityKva',
      'location',
      'cell',
      'assetCode',
      'lengthMm',
      'widthMm',
      'conveyor',
      'efficiency',
    ]);
    expect(fields[0]).toMatchObject({ required: true });
    expect(fields[1]).toMatchObject({ kind: 'choice', choices: [{ value: 's1', label: 'CNC' }] });
    expect(fields.filter((f) => f.required)).toHaveLength(1);
  });

  it('sends only what was filled, trimmed', () => {
    expect(addMachineBody({ code: ' VC-60 ', make: '', year: '2026' })).toEqual({
      code: 'VC-60',
      year: '2026',
    });
  });
});
