// @vitest-environment node
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import type { Column } from './data-table.js';
import { withHeat } from './domain/engine-table.js';

type R = { id: string; cells: { sort: number | string }[] };
const header = ['Name', 'Jan', 'Feb', 'Mar', 'Total'].map((label) => ({ label }));
const rows: R[] = [
  { id: 'a', cells: [{ sort: 'Zara' }, { sort: 10 }, { sort: 0 }, { sort: 5 }, { sort: 15 }] },
  { id: 'b', cells: [{ sort: 'Omid' }, { sort: 2 }, { sort: 4 }, { sort: 1 }, { sort: 7 }] },
  {
    id: 't',
    cells: [{ sort: 'PLANT TOTAL' }, { sort: 12 }, { sort: 4 }, { sort: 6 }, { sort: 22 }],
  },
];
const base: Column<R>[] = header.map((h, i) => ({
  key: String(i),
  label: h.label,
  cell: (r: R) => String(r.cells[i]?.sort),
}));
const html = (cols: Column<R>[], row: R, at: number) =>
  renderToStaticMarkup(createElement('div', null, cols[at]!.cell(row)));

describe('a month grid read as heat', () => {
  it('tints month cells by their share of the largest, in five steps, text unchanged', () => {
    const cols = withHeat(base, { header }, rows);
    expect(html(cols, rows[0]!, 1)).toBe('<div><span data-heat="5">10</span></div>');
    expect(html(cols, rows[1]!, 2)).toBe('<div><span data-heat="2">4</span></div>');
    expect(html(cols, rows[1]!, 3)).toBe('<div><span data-heat="1">1</span></div>');
  });

  it('leaves a 0, the total row, the name and the Total column plain', () => {
    const cols = withHeat(base, { header }, rows);
    expect(html(cols, rows[0]!, 2)).toBe('<div>0</div>');
    expect(html(cols, rows[2]!, 1)).toBe('<div>12</div>');
    expect(cols[0]).toBe(base[0]);
    expect(cols[4]).toBe(base[4]);
  });

  it('does nothing to a table with fewer than three months', () => {
    const two = ['Name', 'Jan', 'Feb', 'Total'].map((label) => ({ label }));
    expect(withHeat(base, { header: two }, rows)).toBe(base);
  });
});
