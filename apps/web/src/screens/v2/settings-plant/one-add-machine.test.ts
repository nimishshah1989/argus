import { describe, expect, it } from 'vitest';
import { ADD_MACHINE_HREF } from '../machines-register/AddMachine.js';
import { machinesSpec } from './plant-specs.js';

// Bug sweep 22 Dec: Settings > Machines kept an older Add machine form (free-text type, no category or capacity) beside
// the Machines register's. The plant keeps one: Settings links to the register's form, already open.
describe('one Add machine form', () => {
  it('Settings > Machines has no add sheet of its own', () => {
    expect(machinesSpec.addable).toBe(false);
  });
  it('links to the Machines register with its Add machine open', () => {
    expect(ADD_MACHINE_HREF).toBe('/analytics/machines?add=machine');
  });
});
