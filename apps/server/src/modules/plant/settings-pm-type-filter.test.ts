import { describe, expect, it } from 'vitest';
import { machinePlansFilter } from './settings-pm.js';

describe('PM plans list filter by machine type (machine tree, S85)', () => {
  it('passes a type alone', () => {
    expect(machinePlansFilter({ type: 'VMC' })).toEqual({ type: 'VMC' });
  });
  it('refuses an empty, long or repeated type', () => {
    for (const type of ['', ' ', 'x'.repeat(121), ['VMC']])
      expect(machinePlansFilter({ type })).toMatchObject({ field: 'type' });
  });
  it('a machine id still wins over a type', () => {
    const id = '1cfefe85-0517-43fd-ac35-0a548e577bcc';
    expect(machinePlansFilter({ machineId: id, type: 'VMC' })).toEqual({ machineId: id });
  });
});
