import { describe, expect, it } from 'vitest';
import { looseText, searchMatches, searchRank, searchScore } from './match.js';

const codes = ['VC-01', 'VC-10', 'VC-11', 'VC-19', 'VC-110', 'TC-03', 'HMC-01'];
const rank = (q: string) => searchRank(codes, q, (c) => c);

describe('a code is found however it is typed', () => {
  it('VC10, vc 10, vc-10 and VC-010 all find VC-10 first', () => {
    for (const q of ['VC10', 'vc 10', 'vc-10', 'VC-010', 'vc.10', 'vc/10'])
      expect(rank(q)[0], q).toBe('VC-10');
  });
  it('the code that is the text comes before codes that only start with it', () => {
    expect(rank('VC1')).toEqual(['VC-01', 'VC-10', 'VC-11', 'VC-19', 'VC-110']);
    expect(rank('vc11')).toEqual(['VC-11', 'VC-110']);
  });
  it('never guesses at a number: VC12 finds nothing, not VC-11 or VC-10', () => {
    expect(rank('VC12')).toEqual([]);
    expect(rank('TC4')).toEqual([]);
  });
  it('drops spaces, dashes, dots, slashes and leading zeros', () => {
    expect(looseText('Cell 06 / A')).toBe('cell6a');
    expect(looseText('BD-0041')).toBe('bd41');
  });
});

describe('words in any order, and small typing mistakes', () => {
  const machines = [
    { code: 'HP-02', name: 'Hydraulic press', make: 'Mazak' },
    { code: 'CP-01', name: 'Air compressor', make: 'Atlas' },
    { code: 'GR-05', name: 'Spindle grinder', make: 'Jainnher' },
  ];
  const find = (q: string) =>
    searchRank(machines, q, (m) => [m.code, m.name, m.make]).map((m) => m.code);

  it('finds every word wherever it sits', () => {
    expect(find('press hydraulic')).toEqual(['HP-02']);
    expect(find('compressor atlas')).toEqual(['CP-01']);
    expect(find('hyd pre')).toEqual(['HP-02']);
  });
  it('forgives a letter wrong, missing, extra or swapped in a longer word', () => {
    expect(find('hydrolic')).toEqual(['HP-02']);
    expect(find('spindel')).toEqual(['GR-05']);
    expect(find('mazk')).toEqual(['HP-02']);
    expect(find('compresor')).toEqual(['CP-01']);
  });
  it('does not forgive short words, so "air" never finds "art"', () => {
    expect(find('ari')).toEqual([]);
  });
  it('ranks a code match above a word found elsewhere, and exact above a typo', () => {
    const rows = [['Spindle check'], ['SP-1', 'Spare pump']];
    expect(searchRank(rows, 'sp1', (r) => r).map((r) => r[0])).toEqual(['SP-1']);
    expect(searchScore('spindle', ['Spindle'])).toBeGreaterThan(
      searchScore('spindel', ['Spindle']),
    );
  });
  it('a number typed alone must be a whole number there: "4" is not "4000"', () => {
    expect(searchMatches('cell 4', ['HMC-01', 'Nexus 4000', 'Cell 1'])).toBe(false);
    expect(searchMatches('cell 4', ['VC-32', 'Cell 4'])).toBe(true);
  });
});

describe('edges', () => {
  it('a blank text keeps every row in its order', () => {
    expect(rank('  ')).toEqual(codes);
  });
  it('treats % and _ as text', () => {
    expect(rank('%')).toEqual([]);
    expect(rank('_')).toEqual([]);
  });
  it('handles empty and missing fields', () => {
    expect(searchMatches('vc', [null, undefined, ''])).toBe(false);
    expect(searchMatches('fitter', [null, 'Asha', 'Fitter'])).toBe(true);
  });
  it('matches Gujarati as typed', () => {
    expect(searchMatches('પંપ', ['હાઇડ્રોલિક પંપ'])).toBe(true);
  });
});

describe('a typed code stays one code', () => {
  it('"vc-14" does not match a row that has VC and 14 apart', () => {
    expect(searchMatches('vc-14', ['VC-3 stopped 14 times'])).toBe(false);
    expect(searchMatches('vc-14', ['VC-14 stopped 3 times'])).toBe(true);
    expect(searchMatches('stopped vc14', ['VC-14 stopped 3 times'])).toBe(true);
  });
});
