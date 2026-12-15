// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { quietColumns, rowBands, tightColumns } from './table-rhythm.js';

type R = { day: string; text: string; n: number; state: string };
const rows: R[] = [
  {
    day: '2026-12-14',
    text: 'spindle alarm on start, operator reset twice',
    n: 1,
    state: 'Planned',
  },
  { day: '2026-12-14', text: 'coolant', n: 2, state: 'Planned' },
  { day: '2026-12-13', text: 'coolant', n: 3, state: 'Planned' },
  { day: '2026-12-12', text: 'chip', n: 4, state: 'Planned' },
];
const cols = [
  { key: 'date', label: 'Date', sortBy: (r: R) => r.day },
  { key: 'problem', label: 'Problem', sortBy: (r: R) => r.text },
  { key: 'n', label: 'Hours', numeric: true, sortBy: (r: R) => r.n },
  { key: 'state', label: 'State', sortBy: (r: R) => r.state },
  { key: 'server', label: 'Shift', sortBy: () => 0 },
];

describe('table rhythm', () => {
  it('bands rows by day, flipping when the day changes', () => {
    expect(rowBands(cols, rows)).toEqual([0, 0, 1, 0]);
  });

  it('alternates rows when there is no date, or one day for all', () => {
    expect(rowBands(cols.slice(1), rows)).toEqual([0, 1, 0, 1]);
    expect(rowBands(cols, rows.slice(0, 2))).toEqual([0, 1]);
  });

  it('uses a column’s own group over the date heuristic', () => {
    const grouped = [{ key: 's', label: 'Shift', group: (r: R) => r.state }];
    expect(rowBands(grouped, rows)).toEqual([0, 1, 0, 1]);
  });

  it('keeps numbers, dates and short codes on one line, never prose or a server placeholder', () => {
    expect([...tightColumns(cols, rows)]).toEqual(['date', 'n', 'state']);
    expect([...tightColumns([{ ...cols[0]!, prose: true }], rows)]).toEqual([]);
  });

  it('quiets a column that says the same on every row, never a server placeholder', () => {
    expect([...quietColumns(cols, rows)]).toEqual(['state']);
  });
});
