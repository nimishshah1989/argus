import { describe, expect, it } from 'vitest';
import type { MachineReply, SegmentReply } from '@uptimo/shared/plant-settings';
import { criticalityMix, inPick, NONE, searchTree, treeOf } from './tree-model.js';

const seg = (id: string, name: string, sort: number) => ({ id, name, sort }) as SegmentReply;
const m = (code: string, segmentId: string | null, category: string | null, extra = {}) =>
  ({
    id: code,
    code,
    segmentId,
    category,
    criticality: null,
    active: true,
    ...extra,
  }) as unknown as MachineReply;

const segments = [seg('u', 'Utilities', 2), seg('c', 'CNC', 1)];
const machines = [
  m('VC-01', 'c', 'VMC'),
  m('VC-02', 'c', 'VMC', { criticality: 'A' }),
  m('TC-01', 'c', 'Turning centre'),
  m('AC-01', 'u', 'Air compressor'),
  m('X-1', null, null),
  m('OLD', 'c', 'VMC', { active: false }),
];

describe('Machines tree (S85)', () => {
  it('lists areas in the board order, types by name, the unfiled last, switched-off machines out', () => {
    const tree = treeOf(machines, segments);
    expect(tree.map((a) => [a.area, a.count])).toEqual([
      ['c', 3],
      ['u', 1],
      [NONE, 1],
    ]);
    expect(tree[0]!.types).toEqual([
      { type: 'Turning centre', count: 1 },
      { type: 'VMC', count: 2 },
    ]);
    expect(tree[2]!.types).toEqual([{ type: NONE, count: 1 }]);
  });

  it('narrows to an area or one type in it', () => {
    expect(
      machines.filter((x) => inPick({ area: 'c', type: 'VMC' }, x)).map((x) => x.code),
    ).toEqual(['VC-01', 'VC-02', 'OLD']);
    expect(inPick({ area: NONE }, machines[4]!)).toBe(true);
    expect(inPick({}, machines[3]!)).toBe(true);
  });

  it('search keeps a matching area whole, or only the matching types', () => {
    const tree = treeOf(machines, segments);
    expect(searchTree(tree, 'util').map((a) => a.area)).toEqual(['u']);
    expect(searchTree(tree, 'vmc')[0]!.types.map((t) => t.type)).toEqual(['VMC']);
  });

  it('reads a blank criticality as B and counts the machines that differ', () => {
    expect(criticalityMix(machines.slice(0, 3))).toEqual({ mostly: 'B', differ: 1, others: ['A'] });
  });
});
