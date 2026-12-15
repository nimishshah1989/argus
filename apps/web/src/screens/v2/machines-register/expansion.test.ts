// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { expansionSpec } from './expansion.js';

const cell = (v: string) => ({ text: v, sort: v });
const table = (rows: [string, string][]) => ({
  id: 'cnc',
  title: '',
  header: [{ label: 'Machine ID' }, { label: 'Segment' }, { label: 'Year' }],
  rows: rows.map(([seg, year], i) => [cell(`M-${i}`), cell(seg), cell(year)]),
  chips: [],
});
const words = { title: 'T', category: 'Year', total: 'Fleet so far' };

describe('the fleet added by year', () => {
  it('stacks machines added per year by segment, with the fleet so far, gap years kept', () => {
    const spec = expansionSpec(
      [
        table([
          ['CNC', '2020'],
          ['CNC', '2022'],
          ['Robot', '2022'],
          ['CNC', '2023'],
          ['CNC', '—'],
        ]),
      ] as never,
      words,
    )!;
    expect(spec.categories).toEqual(['2020', '2021', '2022', '2023']);
    expect(spec.bars.map((b) => [b.name, b.values])).toEqual([
      ['CNC', [1, undefined, 1, 1]],
      ['Robot', [undefined, undefined, 1, undefined]],
    ]);
    expect(spec.line?.values).toEqual([1, 1, 3, 4]);
  });

  it('draws nothing under three years or without the columns', () => {
    expect(
      expansionSpec(
        [
          table([
            ['CNC', '2020'],
            ['CNC', '2021'],
          ]),
        ] as never,
        words,
      ),
    ).toBeNull();
    expect(expansionSpec([], words)).toBeNull();
  });
});
