import { DEFAULT_PROFILE } from '@uptimo/shared';
import { describe, expect, it } from 'vitest';
import { comparePair, type ComparePairResult } from '../src/index.js';
import { ENGINE_DATA } from './answer-key/fixture.js';

/**
 * Bhavin, 23 Dec: Compare showed only the first type's machines (the most numerous), with no way to pick another
 * type. The page now lists every type with its machines, so the picker can offer them all.
 */
const INPUT = { data: ENGINE_DATA, asOf: '2026-11-11', profile: DEFAULT_PROFILE };

function pageOf(result: ComparePairResult) {
  if (result.kind !== 'page') throw new Error(`expected a page, got ${result.kind}`);
  return result;
}

describe('comparePair kinds', () => {
  const page = pageOf(comparePair(INPUT));

  it('lists more than one type, most machines first, the default type first with the same codes as options', () => {
    expect(page.kinds.length).toBeGreaterThan(1);
    expect(page.kinds[0]!.codes).toEqual(page.options);
    const counts = page.kinds.map((kind) => kind.codes.length);
    expect(counts).toEqual([...counts].sort((left, right) => right - left));
  });

  it('every code sits in exactly one type, and a pair of another type opens with that type in its options', () => {
    const all = page.kinds.flatMap((kind) => kind.codes);
    expect(new Set(all).size).toBe(all.length);
    const other = page.kinds.find((kind, at) => at > 0 && kind.codes.length >= 2)!;
    const [a, b] = other.codes as [string, string];
    const picked = pageOf(comparePair(INPUT, { a, b }));
    expect(picked.pair).toEqual({ a, b });
    expect(picked.options).toEqual(other.codes);
    expect(picked.kinds).toEqual(page.kinds);
  });
});
