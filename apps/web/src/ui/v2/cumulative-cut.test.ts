// @vitest-environment node
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { cumulativeCut, runningShare } from './cumulative-cut.js';
import { additiveColumn, cutOf, withRunning } from './domain/engine-table.js';
import type { Column } from './data-table.js';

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

  it('cuts a skewed pair, and shades neither of two equal rows', () => {
    expect(cut([90, 10])).toEqual(['r0']);
    expect(cut([5, 5])).toEqual([]);
  });

  it('puts rows of one size in together, or out together', () => {
    expect(cut([30, 30, 30, 10])).toEqual(['r0', 'r1', 'r2']);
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

describe('the cut of a printed table', () => {
  it('leaves a total row out of the sum and never shades it', () => {
    const header = [
      { label: 'Cell', numeric: false },
      { label: 'BD hours', numeric: true, look: 'loss' as const },
    ];
    const rows = [
      ['Cell 1', 60],
      ['Cell 2', 20],
      ['Cell 3', 20],
      ['PLANT TOTAL', 100],
    ].map(([text, sort], i) => ({
      id: `r${i}`,
      cells: [{ sort: String(text) }, { sort: Number(sort) }],
    }));
    expect([...(cutOf({ header }, rows) ?? [])]).toEqual(['r0']);
  });
});

describe('the running share', () => {
  const share = (values: number[]) =>
    [
      ...runningShare(
        rows(values),
        (r) => r.id,
        (r) => r.v,
      ),
    ].map(([k, v]) => [k, Math.round(v * 100)]);

  it('adds up largest first, to the whole', () => {
    expect(share([10, 50, 40])).toEqual([
      ['r1', 50],
      ['r2', 90],
      ['r0', 100],
    ]);
  });

  it('gives rows of one size the same share, and leaves out rows with nothing', () => {
    expect(share([40, 20, 20, 0])).toEqual([
      ['r0', 50],
      ['r1', 100],
      ['r2', 100],
    ]);
  });
});

describe('the running share in the additive column', () => {
  const header = [
    { label: 'Cell', numeric: false },
    { label: 'BD hours', numeric: true, look: 'loss' as const },
  ];
  const data = [
    { id: 'a', cells: [{ sort: 'Cell 1' }, { sort: 75 }] },
    { id: 'b', cells: [{ sort: 'Cell 2' }, { sort: 25 }] },
    { id: 't', cells: [{ sort: 'PLANT TOTAL' }, { sort: 100 }] },
  ];
  const base: Column<(typeof data)[number]>[] = header.map((h, i) => ({
    key: String(i),
    label: h.label,
    cell: (r: (typeof data)[number]) => String(r.cells[i]?.sort),
  }));
  const html = (cols: Column<(typeof data)[number]>[], row: (typeof data)[number], at: number) =>
    renderToStaticMarkup(createElement('div', null, cols[at]!.cell(row)));

  it('keeps the columns as they were and adds the share under the additive number', () => {
    const cols = withRunning(base, { header }, data, 'Running share');
    expect(cols.map((c) => c.label)).toEqual(['Cell', 'BD hours']);
    expect(html(cols, data[0]!, 1)).toContain('75');
    expect(html(cols, data[0]!, 1)).toContain('75%');
    expect(html(cols, data[1]!, 1)).toContain('100%');
  });

  it('gives a total row no share, and leaves other columns and plain tables alone', () => {
    const cols = withRunning(base, { header }, data, 'Running share');
    expect(html(cols, data[2]!, 1)).not.toContain('%');
    expect(cols[0]).toBe(base[0]);
    const plain = [{ label: 'Cell', numeric: false }];
    expect(withRunning(base, { header: plain }, data, 'x')).toBe(base);
  });
});
