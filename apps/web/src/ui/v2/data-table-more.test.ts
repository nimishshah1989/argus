// @vitest-environment node
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import '../../i18n/index.js';
import { DataTable } from './data-table.js';

/** Ticket 842: `more` (e.g. "load older") shows only where the loaded rows end: the last page, or the only one. */
const table = (n: number) =>
  renderToStaticMarkup(
    createElement(DataTable<{ id: string }>, {
      rows: Array.from({ length: n }, (_, i) => ({ id: `r${i}` })),
      rowKey: (row) => row.id,
      columns: [{ key: 'id', label: 'Id', cell: (row) => row.id }],
      filters: [],
      text: (row) => row.id,
      words: { title: 'T', search: 'S', showing: '{from}-{to} of {total}', noResults: 'None' },
      more: createElement('button', { type: 'button' }, 'LOAD-OLDER'),
    }),
  );

describe('DataTable more', () => {
  it('is drawn under the rows, however many there are: every row is in the table (review row 33)', () => {
    expect(table(4)).toContain('LOAD-OLDER');
    expect(table(10)).toContain('LOAD-OLDER');
    expect(table(25)).toContain('LOAD-OLDER');
  });
});
