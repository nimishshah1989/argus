import { describe, expect, it } from 'vitest';
import { addMachineFields, listsFor } from './add-machine.js';

const t = (key: string) => key;
const item = (list: string, label: string, tag?: string, active = true) => ({
  list,
  code: label,
  label,
  active,
  ...(tag ? { tag } : {}),
});
const config = {
  segments: [
    { id: 's-cnc', code: 'CNC' },
    { id: 's-conv', code: 'Conventional' },
    { id: 's-dg', code: 'DG' },
  ],
  machines: [
    { segment_id: 's-cnc', category: 'Old VMC', cell: null },
    { segment_id: 's-conv', category: 'Lathe', cell: null },
  ],
  lists: {
    machine_category: [
      item('machine_category', 'VMC', 'CNC'),
      item('machine_category', 'HMC', 'CNC'),
      item('machine_category', 'Retired', 'CNC', false),
      item('machine_category', 'Drill', 'Process'),
    ],
    machine_capacity: [
      item('machine_capacity', '250 KVA'),
      item('machine_capacity', '1,000 KVA'),
      item('machine_capacity', 'Spare'),
    ],
  },
} as never;

/** ADR 0227 (Bhaven's review row 36): Add machine picks from the factory setup in Settings. */
describe('Add machine reads the factory setup', () => {
  it('takes a register’s categories from Settings by its code, active only', () => {
    expect(listsFor(config, 's-cnc').categories).toEqual(['HMC', 'VMC']);
  });

  it('keeps what the machines carry while the register has no categories set up', () => {
    expect(listsFor(config, 's-conv').categories).toEqual(['Lathe']);
  });

  it('gives a DG set its capacity as a pick, keeping the number', () => {
    const field = addMachineFields(t, 'dg', listsFor(config, 's-dg')).find(
      (f) => f.name === 'capacityKva',
    );
    expect(field?.kind).toBe('choice');
    expect(field?.choices).toEqual([
      { value: '250', label: '250 KVA' },
      { value: '1000', label: '1,000 KVA' },
    ]);
  });
});
