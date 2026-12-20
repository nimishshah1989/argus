// @vitest-environment node
import { createElement as h } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import '../../../i18n/index.js';
import { HOURS, WORDS, nameColumn, type Hours } from '../insight-fixture.js';
import { PagedTable, type SelectFilter } from '../paged-table.js';

const select = (key: string, value: string): SelectFilter => ({
  key,
  label: key,
  all: 'All',
  value,
  options: ['A', 'B'],
  onChange: () => {},
});

const paged = (total: number | undefined, extra: object = {}) =>
  renderToStaticMarkup(
    h(PagedTable<Hours>, {
      rows: HOURS.slice(0, Math.min(total ?? 10, 10)),
      rowKey: (r) => r.name,
      columns: [nameColumn],
      filters: [],
      chip: '',
      onChip: () => {},
      onQuery: () => {},
      page: 1,
      total,
      onPage: () => {},
      loading: false,
      words: { ...WORDS, more: 'Show more rows', loading: 'Loading' },
      onOpen: () => {},
      ...extra,
    }),
  );

describe('a filtered paged table keeps its count: edges (ticket 757)', () => {
  it('a blank search is no filter', () => {
    expect(paged(5, { query: '   ' })).not.toContain('Rows: 5');
  });

  it('the all chip, by key all or empty, is no filter', () => {
    expect(paged(5, { chip: 'all' })).not.toContain('Rows: 5');
    expect(paged(5, { chip: '' })).not.toContain('Rows: 5');
  });

  it('any one select set is a filter, even when the others are all', () => {
    expect(paged(2, { selects: [select('cell', ''), select('shift', 'B')] })).toContain('Rows: 2');
  });

  it('narrowed from outside counts as a filter on its own, with the head blank', () => {
    expect(
      paged(3, { narrowed: true, query: '', chip: 'all', selects: [select('cell', '')] }),
    ).toContain('Rows: 3');
    expect(paged(25, { narrowed: true })).toContain('Rows: 25');
  });

  it('a filtered list of 10 or more pages as before', () => {
    const html = paged(25, { query: 'press' });
    expect(html).toContain('Rows: 25');
  });

  it('a list the server does not count offers more rows while it says more follow, filtered or not (review row 33)', () => {
    expect(paged(undefined, { hasNext: true })).toContain('Show more rows');
    expect(paged(undefined, { hasNext: true, query: 'x' })).toContain('Show more rows');
    expect(paged(undefined, { hasNext: false })).not.toContain('Show more rows');
    expect(paged(undefined, { hasNext: true })).not.toContain('>Next<');
  });

  it('an unfiltered list of exactly 10 keeps its count', () => {
    expect(paged(10)).toContain('Rows: 10');
  });
});
