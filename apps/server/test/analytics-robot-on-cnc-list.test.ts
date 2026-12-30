import { describe, expect, it } from 'vitest';
import { engineMachine } from '../src/modules/analytics/load.js';

/**
 * ADR 0397 point 4: the cutover files the Robot in a segment of its own, but Bhavin's tool keeps it on the CNC master
 * (category Robot), and the engine's registers, tiles and checks are written for that. The engine reads it as CNC,
 * category Robot, left out of production data.
 */
const row = (segment: string | null, category: string | null) => ({
  id: 'm1',
  code: 'BOXY',
  segment,
  category,
  cell: null,
  location: null,
  make: null,
  model: null,
  controller: null,
  serial: null,
  controller_model: null,
  controller_serial: null,
  year: null,
  purchased_on: null,
  power_kw: null,
  capacity_kva: null,
  asset_code: null,
  status: 'active',
  criticality: null,
  metadata: {},
});

describe('the Robot on the CNC list', () => {
  it('reads a machine in the Robot segment as CNC, category Robot, out of production data', () => {
    const machine = engineMachine(row('Robot', 'Robot'));
    expect(machine.segment).toBe('CNC');
    expect(machine.category).toBe('Robot');
    expect(machine.excludedFromProduction).toBe(true);
  });

  it('keeps every other segment as the plant spells it', () => {
    expect(engineMachine(row('Conventional', 'Band saw')).segment).toBe('Conventional');
    expect(engineMachine(row('CNC', 'VMC')).segment).toBe('CNC');
    expect(engineMachine(row('CNC', 'VMC')).excludedFromProduction).toBe(false);
    expect(engineMachine(row(null, null)).segment).toBeNull();
  });
});
