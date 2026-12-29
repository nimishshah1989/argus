// @vitest-environment node
import { createElement as h } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import '../../../i18n/index.js';
import { ColumnsPanel } from './Columns.js';
import { fileHead, proposeColumns } from './column-match.js';

const draw = (grid: string[][]): string => {
  const head = fileHead(grid)!;
  return renderToStaticMarkup(
    h(ColumnsPanel, {
      step: 'shifts',
      fileName: 'shifts.xlsx',
      rows: head.rows,
      columns: proposeColumns('shifts', head),
      onCheck: () => {},
      onCancel: () => {},
    }),
  );
};

describe('ColumnsPanel', () => {
  it("lists the company's columns with their first values and the proposed reading", () => {
    const html = draw([
      ['Shift', 'Description', 'In Time', 'Out Time', 'Supervisor'],
      ['1', 'First', '07:00', '15:30', 'A'],
    ]);
    expect(html).toContain('shifts.xlsx · 1 rows · 5 columns found');
    expect(html).toContain('In Time');
    expect(html).toContain('07:00');
    expect(html).toMatch(/<option value="startsAt" selected="">Starts at<\/option>/);
    expect(html).toContain('Leave out');
    expect(html).toContain('Check 1 row');
    expect(html).not.toContain('It must be filled');
  });

  it('names a must-fill column nobody chose and keeps Check off', () => {
    const html = draw([
      ['Shift', 'Description'],
      ['1', 'First'],
    ]);
    expect(html).toContain('Choose which column is Starts at, Ends at. It must be filled.');
    expect(html).toMatch(/<button[^>]*disabled=""[^>]*>Check 1 row/);
  });
});
