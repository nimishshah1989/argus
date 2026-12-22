// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { cellCounts, factoryMap } from './factory-map.js';

const m = (code: string, segment: string, cell = 'Cell 316') =>
  ({ id: code, code, segment, location: 'Plant 1', cell }) as never;

/** Bhaven's review row 38 (22 Dec): a cell says how many machines, and of which register when it mixes them. */
describe('factory map cell counts', () => {
  it('counts each register in the register order when a cell mixes them', () => {
    const machines = [
      m('VC-1', 'CNC'),
      m('VC-2', 'CNC'),
      m('PR-1', 'Process'),
      m('CV-1', 'Conventional'),
    ];
    const tree = factoryMap(machines, new Set(['CNC', 'Process', 'Conventional']));
    const cell = tree.locations[0]!.cells[0]!;
    expect(cellCounts(cell)).toEqual([
      { name: 'CNC', count: 2 },
      { name: 'Conventional', count: 1 },
      { name: 'Process', count: 1 },
    ]);
  });

  it('keeps only the registers shown', () => {
    const tree = factoryMap([m('VC-1', 'CNC'), m('PR-1', 'Process')], new Set(['CNC']));
    expect(cellCounts(tree.locations[0]!.cells[0]!)).toEqual([{ name: 'CNC', count: 1 }]);
  });
});
