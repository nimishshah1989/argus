// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { cumulativeCut } from './cumulative-cut.js';

const rows = (values: number[]) => values.map((v, i) => ({ id: `r${i}`, v }));
const cut = (values: number[], share?: number) =>
  [
    ...cumulativeCut(
      rows(values),
      (r) => r.id,
      (r) => r.v,
      share,
    ),
  ].sort();

describe('the rows that make half of a loss', () => {
  it('takes the largest first until the running share reaches half, the crossing row included', () => {
    // 50 + 30 = 80 of 100: the first row alone is exactly half
    expect(cut([50, 30, 10, 5, 5])).toEqual(['r0']);
    expect(cut([40, 30, 20, 10])).toEqual(['r0', 'r1']);
  });

  it('ranks by size, not by order', () => {
    expect(cut([10, 20, 70, 10, 10])).toEqual(['r2']);
  });

  it('has no cut when nothing adds up or everything would be in it', () => {
    expect(cut([0, 0, 0])).toEqual([]);
    expect(cut([5, 5])).toEqual([]);
    expect(cut([10, 10, 10, 10], 1)).toEqual([]);
  });

  it('ignores dashes and non-numbers', () => {
    expect(cut([60, Number.NaN, 20, 10, 10])).toEqual(['r0']);
  });
});
