import { describe, expect, it } from 'vitest';
import { addPick, chooseKind, pairOf, pickStart, removePick } from './picker.js';

/** Bhavin, 23 Dec: pick the type, then two machines of it in one row; a new type clears the picks. */
const KINDS = [
  { name: 'CNC', codes: Array.from({ length: 132 }, (_, i) => `CNC-${i + 1}`) },
  { name: 'TC', codes: ['TC-01', 'TC-02', 'TC-03'] },
  { name: 'DG', codes: ['DG-01'] },
];

describe('Compare picker', () => {
  it('starts on the shown pair: its type, both machines picked', () => {
    expect(pickStart(KINDS, { a: 'TC-02', b: 'TC-01' })).toEqual({
      kind: 'TC',
      picks: ['TC-02', 'TC-01'],
    });
  });

  it('arriving from a machine page starts on that machine and its type', () => {
    expect(pickStart(KINDS, { a: 'CNC-1', b: 'CNC-2' }, 'TC-03')).toEqual({
      kind: 'TC',
      picks: ['TC-03'],
    });
  });

  it('a new type clears the picks; the same type keeps them', () => {
    const shown = pickStart(KINDS, { a: 'TC-02', b: 'TC-01' });
    expect(chooseKind(shown, 'CNC')).toEqual({ kind: 'CNC', picks: [] });
    expect(chooseKind(shown, 'TC')).toBe(shown);
  });

  it('two picks open the pair; a third is refused; a repeat is ignored', () => {
    let state = chooseKind(pickStart(KINDS, { a: 'TC-02', b: 'TC-01' }), 'CNC');
    state = addPick(state, 'CNC-131');
    expect(pairOf(state)).toBeNull();
    expect(addPick(state, 'CNC-131')).toBe(state);
    state = addPick(state, 'CNC-7');
    expect(pairOf(state)).toEqual({ a: 'CNC-131', b: 'CNC-7' });
    expect(addPick(state, 'CNC-9')).toBe(state);
    expect(pairOf(removePick(state, 'CNC-131'))).toBeNull();
  });
});
