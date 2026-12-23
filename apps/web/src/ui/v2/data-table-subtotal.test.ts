// @vitest-environment node
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import '../../i18n/index.js';
import { DataTable } from './data-table.js';

/**
 * ADR 0324: a subtotal line in the body (a quarter's total under its months) is drawn in place and marked, but the
 * table sizes its bars from the other rows only, so the months keep their own scale.
 */
type Row = { id: string; hours: number };
const ROWS: Row[] = [
  { id: 'Jan', hours: 20 },
  { id: 'Feb', hours: 40 },
  { id: 'Mar', hours: 10 },
  { id: 'Q1 total', hours: 70 },
];

const html = (subtotal?: (row: Row) => boolean) =>
  renderToStaticMarkup(
    createElement(DataTable<Row>, {
      rows: ROWS,
      rowKey: (row) => row.id,
      columns: [
        { key: 'id', label: 'Month', cell: (row) => row.id },
        {
          key: 'hours',
          label: 'Downtime hrs',
          numeric: true,
          look: 'loss',
          sortBy: (row) => row.hours,
          cell: (row) => String(row.hours),
        },
      ],
      filters: [],
      text: (row) => row.id,
      words: { title: 'T', search: 'S', showing: '{from}-{to} of {total}', noResults: 'None' },
      ...(subtotal ? { subtotal } : {}),
    }),
  );

const widths = (markup: string) =>
  [...markup.matchAll(/v2-cellbar-track[^>]*><span style="width:([\d.]+)%/g)].map((m) =>
    Number(m[1]),
  );

describe('DataTable subtotal lines', () => {
  it('without them every row counts: the largest month is a fraction of the total line', () => {
    expect(widths(html())[1]).toBeCloseTo(57.1, 1);
  });

  it('with them the largest month fills its bar, and the line is marked', () => {
    const markup = html((row) => row.id.endsWith('total'));
    expect(widths(markup).slice(0, 3)).toEqual([50, 100, 25]);
    expect(markup.match(/data-subtotal="true"/g)).toHaveLength(1);
  });
});
