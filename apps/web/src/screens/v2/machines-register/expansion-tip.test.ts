// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { expansionSpec } from './expansion.js';

const cell = (v: string) => ({ text: v, sort: v });
const table = (rows: [string, string, string, string][]) => ({
  id: 'cnc',
  title: '',
  header: [{ label: 'Machine ID' }, { label: 'Model' }, { label: 'Segment' }, { label: 'Year' }],
  rows: rows.map((r) => r.map(cell)),
  chips: [],
});
const words = {
  title: 'T',
  category: 'Year',
  total: 'Fleet',
  more: (n: number) => `and ${n} more`,
};

describe('the fleet timeline names the machines added (Bhaven review row 35)', () => {
  it('lists each year and segment its machines with their model, for the tooltip', () => {
    const spec = expansionSpec(
      [
        table([
          ['VC-1', 'V-500', 'CNC', '2020'],
          ['TC-3', '', 'CNC', '2022'],
          ['RB-1', 'R-9', 'Robot', '2022'],
          ['VC-2', 'V-600', 'CNC', '2022'],
          ['VC-3', 'V-700', 'CNC', '2023'],
        ]),
      ] as never,
      words,
    )!;
    const cnc = spec.bars.find((b) => b.name === 'CNC')!;
    expect(spec.categories).toEqual(['2020', '2021', '2022', '2023']);
    expect(cnc.details).toEqual([
      ['VC-1 · V-500'],
      undefined,
      ['TC-3', 'VC-2 · V-600'],
      ['VC-3 · V-700'],
    ]);
    expect(spec.bars.find((b) => b.name === 'Robot')!.details).toEqual([
      undefined,
      undefined,
      ['RB-1 · R-9'],
      undefined,
    ]);
  });

  it('shows twelve machines of a busy year and counts the rest', () => {
    const rows = Array.from(
      { length: 15 },
      (_, i) => [`VC-${i}`, 'V', 'CNC', '2022'] as [string, string, string, string],
    );
    const spec = expansionSpec(
      [table([['TC-1', 'T', 'CNC', '2020'], ['TC-2', 'T', 'CNC', '2021'], ...rows])] as never,
      words,
    )!;
    const year = spec.bars[0]!.details![2]!;
    expect(year).toHaveLength(13);
    expect(year[12]).toBe('and 3 more');
  });
});
