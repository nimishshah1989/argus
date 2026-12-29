import { describe, expect, it } from 'vitest';
import { afterSave, gridRows, pasteInto, setCell, SPARE_ROWS } from './sheet-model.js';

describe('setup sheet rows (S90)', () => {
  it('lays kept rows out in order and keeps spare rows at the foot', () => {
    const rows = gridRows(
      [
        { row: 3, cells: ['VC-02'], state: 'draft', message: 'Fill Segment' },
        { row: 1, cells: ['VC-01', 'VMC'], state: 'saved', message: 'Saved' },
      ],
      3,
    );
    expect(rows.map((r) => r.row)).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
    expect(rows[1]!.state).toBe('empty');
    expect(rows[0]!.cells).toEqual(['VC-01', 'VMC', '']);
    expect(rows.slice(3).every((r) => r.state === 'empty')).toBe(true);
    expect(rows.slice(3)).toHaveLength(SPARE_ROWS);
  });

  it('marks a typed row to save', () => {
    const rows = setCell(gridRows([], 2), 0, 1, 'VMC');
    expect(rows[0]).toMatchObject({ cells: ['', 'VMC'], dirty: true });
  });

  it('pastes across and down from the cell, adds rows when the paste runs past the foot, and drops extra columns', () => {
    const grid = Array.from({ length: 8 }, (_, i) => [`M-${i + 1}`, 'VMC', 'extra', 'more']);
    const { rows, touched } = pasteInto(gridRows([], 3), { index: 1, col: 0 }, grid, 3);
    expect(touched).toEqual([2, 3, 4, 5, 6, 7, 8, 9]);
    expect(rows[1]!.cells).toEqual(['M-1', 'VMC', 'extra']);
    expect(rows[8]!.cells[0]).toBe('M-8');
    expect(rows.slice(-SPARE_ROWS).every((r) => r.cells.every((c) => c === ''))).toBe(true);
  });

  it('takes the server’s word, blanks a row sent empty, and keeps typed cells of a saved person', () => {
    let rows = gridRows([{ row: 1, cells: ['A'], state: 'draft', message: '' }], 2);
    rows = setCell(rows, 1, 0, 'Asha');
    rows = setCell(rows, 0, 0, '');
    const next = afterSave(
      rows,
      [1, 2],
      [{ row: 2, cells: [], state: 'saved', message: 'Saved. Change it on the People page.' }],
    );
    expect(next[0]).toMatchObject({ state: 'empty', message: '' });
    expect(next[1]).toMatchObject({ state: 'saved', cells: ['Asha', ''] });
  });
});
