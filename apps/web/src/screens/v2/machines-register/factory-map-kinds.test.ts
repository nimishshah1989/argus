// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { keptMachines, kindMix, kindOfMachine, mapKinds } from './factory-map.js';
import { downMachines } from './FactoryMap.js';

const m = (code: string, segment: string, category: string | null) =>
  ({ id: code, code, segment, category, location: 'Bay 1', cell: 'Cell A' }) as never;

const fleet = [
  m('TC-1', 'CNC', 'Turning Center'),
  m('VC-1', 'CNC', 'VMC'),
  m('VC-2', 'CNC', 'VMC'),
  m('LT-1', 'Conventional', 'Lathe'),
  m('AC-1', 'Utility', 'Air Compressor'),
  m('X-1', 'CNC', null),
];

/** The factory map in machine type colours (23 Dec): the key, the mix, the filter and the red rings. */
describe('factory map by machine kind', () => {
  it('reads each machine kind as its chip does (ADR 0150)', () => {
    expect(fleet.map(kindOfMachine)).toEqual([
      'turning',
      'vmc',
      'vmc',
      'conventional',
      'utility',
      'other',
    ]);
  });

  it('keys kinds under their register, in the register order, with counts', () => {
    expect(mapKinds(fleet)).toEqual([
      {
        name: 'CNC',
        count: 4,
        kinds: [
          { kind: 'turning', count: 1 },
          { kind: 'vmc', count: 2 },
          { kind: 'other', count: 1 },
        ],
      },
      { name: 'Conventional', count: 1, kinds: [{ kind: 'conventional', count: 1 }] },
      { name: 'Utility', count: 1, kinds: [{ kind: 'utility', count: 1 }] },
    ]);
    expect(kindMix(fleet).map((k) => k.kind)).toEqual([
      'turning',
      'vmc',
      'conventional',
      'utility',
      'other',
    ]);
  });

  it('hides the kinds turned off and, asked, keeps only machines with a breakdown open', () => {
    expect(
      keptMachines(fleet, ['vmc', 'other'], null).map((x) => (x as { code: string }).code),
    ).toEqual(['TC-1', 'LT-1', 'AC-1']);
    expect(keptMachines(fleet, [], new Set(['VC-2'])).length).toBe(1);
  });

  it('rings a machine while its breakdown is open and it is not running again', () => {
    const ticket = (machineId: string | null, extra: object) =>
      ({ kind: 'stopped', status: 'open', machineRunningAt: null, machineId, ...extra }) as never;
    const down = downMachines(
      [
        ticket('VC-1', {}),
        ticket('VC-2', { machineRunningAt: '2026-12-23T05:00:00Z' }),
        ticket(null, { machineSnapshot: { code: 'LT-1' } }),
        ticket('AC-1', { kind: 'support' }),
      ],
      fleet,
    );
    expect([...down].sort()).toEqual(['LT-1', 'VC-1']);
  });
});
