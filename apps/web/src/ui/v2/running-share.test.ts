// @vitest-environment node
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { runningShare } from './cumulative-cut.js';
import { withRunning } from './domain/engine-table.js';
import type { Column } from './data-table.js';

const rows = (values: number[]) => values.map((v, i) => ({ id: `r${i}`, v }));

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
    expect(html(cols, data[0]!, 1)).toContain('data-running="75%"');
    expect(html(cols, data[1]!, 1)).toContain('data-running="100%"');
  });

  it('gives a total row no share, and leaves other columns and plain tables alone', () => {
    const cols = withRunning(base, { header }, data, 'Running share');
    expect(html(cols, data[2]!, 1)).not.toContain('data-running');
    expect(cols[0]).toBe(base[0]);
    const plain = [{ label: 'Cell', numeric: false }];
    expect(withRunning(base, { header: plain }, data, 'x')).toBe(base);
  });
});
