import { describe, expect, it } from 'vitest';
import { machinePlansFilter } from './settings-pm.js';

const ID = '1cfefe85-0517-43fd-ac35-0a548e577bcc';

describe('PM plans list filter (machine page reads only its own plans)', () => {
  it('reads every plan when no machine is named', () => {
    expect(machinePlansFilter({})).toEqual({});
  });
  it('passes a machine id and its type', () => {
    expect(machinePlansFilter({ machineId: ID, category: 'VMC' })).toEqual({
      machineId: ID,
      category: 'VMC',
    });
    expect(machinePlansFilter({ machineId: ID })).toEqual({ machineId: ID });
  });
  it('refuses anything that is not a machine id', () => {
    expect(machinePlansFilter({ machineId: "x' OR 1=1" })).toMatchObject({ field: 'machineId' });
    expect(machinePlansFilter({ machineId: [ID] })).toMatchObject({ field: 'machineId' });
    expect(machinePlansFilter({ machineId: ID, category: 'x'.repeat(121) })).toMatchObject({
      field: 'category',
    });
  });
});
