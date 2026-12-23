import { describe, expect, it } from 'vitest';
import { printedTable } from '../../screens/v2/printed-page/table.js';
import { isLabelHead } from './table-look.js';

describe('a label column sits on the left whatever its values', () => {
  it('reads names of things as labels and quantities as numbers', () => {
    for (const label of ['Cell', 'Serial', 'Sr No', 'Sr. No.', 'Location', 'Model'])
      expect(isLabelHead(label), label).toBe(true);
    for (const label of ['Year', 'Age', 'Power', 'Hours', 'Breakdowns', 'Cells', 'Downtime'])
      expect(isLabelHead(label), label).toBe(false);
  });

  it('keeps cells named "2" and "7" left while the hours beside them stay right', () => {
    const { header } = printedTable({
      title: 'Hours by cell',
      header: ['Cell', 'Hours'],
      rows: [
        ['2', '13.2'],
        ['7', '6.0'],
      ],
      rowCount: 2,
      truncated: false,
    });
    expect(header.map((h) => h.numeric)).toEqual([false, true]);
  });
});
