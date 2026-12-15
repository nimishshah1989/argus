// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { cumulativeCut } from './cumulative-cut.js';
import { additiveColumn } from './domain/engine-table.js';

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

describe('which column a table adds up', () => {
  const head = (label: string, look: 'loss' | 'plain' | 'gain' = 'loss', numeric = true) => ({
    label,
    numeric,
    look,
  });

  it('picks the first loss column whose header names a total', () => {
    expect(additiveColumn({ header: [head('Machine', 'plain', false), head('BD hours')] })).toBe(1);
    expect(additiveColumn({ header: [head('MTTR (hrs)'), head('Breakdowns')] })).toBe(1);
  });

  it('skips rates, averages and shares, and columns with no loss look', () => {
    expect(additiveColumn({ header: [head('% of hours'), head('Avg hours')] })).toBe(-1);
    expect(additiveColumn({ header: [head('Availability', 'gain'), head('Cell', 'plain')] })).toBe(
      -1,
    );
  });

  it("follows the table's own measure when it has one", () => {
    const header = [head('Hours'), head('Cost')];
    expect(additiveColumn({ header, meaning: { worse: 'high', additive: true, column: 1 } })).toBe(
      1,
    );
    expect(additiveColumn({ header, meaning: { worse: 'high', column: 1 } })).toBe(-1);
    expect(additiveColumn({ header, meaning: { worse: 'low', additive: true, column: 1 } })).toBe(
      -1,
    );
  });
});
