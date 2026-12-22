import { describe, expect, it } from 'vitest';
import { cellName, codeLabel } from '../src/analytics/report-period.js';
import { bareCell } from '../src/analytics/cell-name.js';

const lists = (rows: Array<[string, string]>) => ({
  maint_code: rows.map(([code, label]) => ({ code, label, active: true })),
});

describe('report row labels say each word once', () => {
  it('prints a cell the plant named "Cell A" as "Cell A", not "Cell Cell A"', () => {
    expect(['Cell A', 'cell1', 'A', '6', 'Cell-6'].map(cellName)).toEqual([
      'Cell A',
      'Cell 1',
      'Cell A',
      'Cell 6',
      'Cell 6',
    ]);
    expect(bareCell('Cellular')).toBe('Cellular');
  });

  it('prints a code whose list label is the code itself once ("M", not "M M")', () => {
    const l = lists([
      ['M', 'M'],
      ['sp', 'SP'],
      ['E', 'Electrical — wiring'],
    ]);
    expect(codeLabel('M', l)).toBe('M');
    expect(codeLabel('sp', l)).toBe('sp');
    expect(codeLabel('E', l)).toBe('E Electrical');
  });
});
