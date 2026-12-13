import { describe, expect, it } from 'vitest';
import { fixFirstBreaches, type Peer } from '../src/analytics/fix-first.js';

// The gallery plant's MTTR by cell (hours) and its plant figure, as the approved wireframe S09 shows them.
const cells: Peer[] = [
  { id: 'c1', name: 'Cell 1', value: 6.15, weight: 492.2 },
  { id: 'c2', name: 'Cell 2', value: 1.56, weight: 317.9 },
  { id: 'c5', name: 'Cell 5', value: 3.13, weight: 153.2 },
  { id: 'c8', name: 'Cell 8', value: 3.26, weight: 779.4 },
  { id: 'c9', name: 'Cell 9', value: 0.7, weight: 18.2 },
];

describe('fixFirstBreaches (ADR 0071, decision 6)', () => {
  it('flags a peer at 2x the plant or worse, and nothing under it', () => {
    const got = fixFirstBreaches(cells, 2.39, { worse: 'high' });
    expect(got.map((b) => b.name)).toEqual(['Cell 1']);
    expect(got[0]).toMatchObject({ reason: 'peers', baseline: 2.39 });
    expect(got[0]!.ratio).toBeCloseTo(2.57, 2);
  });

  it('inverts the ratio when low is worse (MTBF)', () => {
    const bands: Peer[] = [
      { id: 'a', name: '0-5 yrs', value: 560.85, weight: 10 },
      { id: 'e', name: '20+ yrs', value: 162.52, weight: 5 },
    ];
    const got = fixFirstBreaches(bands, 439.9, { worse: 'low' });
    expect(got.map((b) => b.name)).toEqual(['20+ yrs']);
    expect(got[0]!.ratio).toBeCloseTo(2.71, 2);
  });

  it('flags an item worse than each of its own last three months', () => {
    const got = fixFirstBreaches(
      [
        { id: 'x', name: 'Cell 5', value: 3.13, history: [2.1, 2.4, 2.8], weight: 1 },
        { id: 'y', name: 'Cell 2', value: 1.56, history: [1.2, 1.7, 1.4], weight: 1 },
        { id: 'z', name: 'Cell 9', value: 0.9, history: [0.5, null, 0.6], weight: 1 },
      ],
      2.39,
      { worse: 'high' },
    );
    expect(got).toEqual([
      expect.objectContaining({ name: 'Cell 5', reason: 'trend', baseline: 2.8 }),
    ]);
  });

  it('reports an item once, as peers, when it breaches both ways', () => {
    const got = fixFirstBreaches(
      [{ id: 'c1', name: 'Cell 1', value: 6.15, history: [3, 4, 5], weight: 1 }],
      2.39,
      { worse: 'high' },
    );
    expect(got).toHaveLength(1);
    expect(got[0]!.reason).toBe('peers');
  });

  it('keeps at most three, biggest weight first, and skips what cannot be compared', () => {
    const many: Peer[] = [
      { id: 'a', name: 'A', value: 10, weight: 1 },
      { id: 'b', name: 'B', value: 10, weight: 4 },
      { id: 'c', name: 'C', value: 10, weight: 3 },
      { id: 'd', name: 'D', value: 10, weight: 2 },
      { id: 'e', name: 'E', value: null, weight: 9 },
      { id: 'f', name: 'F', value: 0, weight: 9 },
    ];
    expect(fixFirstBreaches(many, 2, { worse: 'high' }).map((b) => b.name)).toEqual([
      'B',
      'C',
      'D',
    ]);
    expect(fixFirstBreaches(many, 0, { worse: 'high' })).toEqual([]);
    expect(fixFirstBreaches(many, null, { worse: 'high' })).toEqual([]);
  });

  it('breaks a weight tie by ratio, then name, then id, the same in every locale', () => {
    const tied: Peer[] = [
      { id: 'z', name: 'Same', value: 4, weight: 5 },
      { id: 'y', name: 'Same', value: 4, weight: 5 },
      { id: 'x', name: 'Alpha', value: 4, weight: 5 },
      { id: 'w', name: 'Low', value: 6, weight: 5 },
    ];
    expect(fixFirstBreaches(tied, 2, { worse: 'high', max: 4 }).map((b) => b.id)).toEqual([
      'w',
      'x',
      'y',
      'z',
    ]);
  });

  it('judges a low-is-worse trend against the lowest of the last three months', () => {
    const mtbf: Peer[] = [
      { id: 'a', name: 'A', value: 40, history: [50, 45, 60], weight: 1 },
      { id: 'b', name: 'B', value: 46, history: [50, 45, 60], weight: 1 },
    ];
    const got = fixFirstBreaches(mtbf, null, { worse: 'low' });
    expect(got.map((b) => [b.id, b.reason, b.baseline])).toEqual([['a', 'trend', 45]]);
  });
});
