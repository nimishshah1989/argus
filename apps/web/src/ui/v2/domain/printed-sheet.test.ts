import { describe, expect, it } from 'vitest';
import { fileOf, printedSheet } from './printed-sheet.js';
import type { PrintedTable } from './printed-table.js';

const cell = (text: string, sort: number | string = text) => ({ text, sort, chips: [] });

const TABLE: PrintedTable = {
  title: 'By Category / Make',
  header: [
    { label: 'Category', numeric: false },
    { label: 'MTTR (Hrs)', numeric: true },
    { label: 'Last', numeric: false },
  ],
  rows: [
    [cell('Turning Center'), cell('1.58', 1.5833333), cell('03-Aug-2026', 20260803)],
    [cell('VMC'), cell('—', ''), cell('')],
  ],
  chips: [],
};

describe('a printed table as its own Excel sheet (row 66)', () => {
  it('keeps the engine header, every row, numbers at full precision and the rest as printed', () => {
    expect(printedSheet(TABLE)).toEqual({
      name: 'By Category   Make',
      rows: [
        ['Category', 'MTTR (Hrs)', 'Last'],
        ['Turning Center', 1.5833333, '03-Aug-2026'],
        ['VMC', '—', ''],
      ],
    });
  });

  it('fills a missing cell and names an untitled table', () => {
    const sheet = printedSheet({ ...TABLE, title: '', rows: [[cell('A')]] });
    expect(sheet.name).toBe('Table');
    expect(sheet.rows[1]).toEqual(['A', '', '']);
  });

  it('names the file in letters, digits and dashes', () => {
    expect(fileOf('Month-on-Month MTTR & MTBF — Cell-wise · MTTR')).toBe(
      'Month-on-Month-MTTR-MTBF-Cell-wise-MTTR',
    );
    expect(fileOf('—')).toBe('table');
  });
});
