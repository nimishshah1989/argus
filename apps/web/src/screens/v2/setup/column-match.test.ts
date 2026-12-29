import { describe, expect, it } from 'vitest';
import { fileHead, isTemplate, keysByPlace, proposeColumns } from './column-match.js';

const grid = [
  [null, null, null],
  ['M/c No.', 'Category', '', 'Remarks'],
  ['TC-03', 'VMC', null, 'check belt'],
  [],
  ['VC-11', 'CNC', 'x', ''],
];

describe('fileHead', () => {
  it('takes the first row that says anything as headings and skips empty columns and rows', () => {
    const head = fileHead(grid)!;
    expect(head.rows).toBe(2);
    expect(head.columns.map((c) => [c.at, c.heading, c.values])).toEqual([
      [0, 'M/c No.', ['TC-03', 'VC-11']],
      [1, 'Category', ['VMC', 'CNC']],
      [2, '', ['x']],
      [3, 'Remarks', ['check belt']],
    ]);
  });

  it('says nothing about an empty file', () => {
    expect(fileHead([[null], ['']])).toBeNull();
  });
});

describe('isTemplate', () => {
  it('is true only for the template headings with every required one', () => {
    expect(
      isTemplate(
        'machines',
        fileHead([
          ['Machine code *', 'Cell'],
          ['VC-1', 'A'],
        ])!,
      ),
    ).toBe(true);
    expect(isTemplate('machines', fileHead([['Cell'], ['A']])!)).toBe(false);
    expect(isTemplate('machines', fileHead(grid)!)).toBe(false);
  });
});

describe('proposeColumns', () => {
  it('proposes by the rules, then a remembered choice wins', () => {
    const head = fileHead(grid)!;
    expect(proposeColumns('machines', head).map((c) => c.key)).toEqual([
      'code',
      'category',
      null,
      null,
    ]);
    const layout = { category: '', remarks: 'location' };
    expect(proposeColumns('machines', head, layout).map((c) => c.key)).toEqual([
      'code',
      null,
      null,
      'location',
    ]);
  });

  it('keeps a remembered key over a guess that collides with it', () => {
    const head = fileHead([
      ['Machine code', 'Asset'],
      ['A', 'B'],
    ])!;
    expect(proposeColumns('machines', head, { asset: 'code' }).map((c) => c.key)).toEqual([
      null,
      'code',
    ]);
  });
});

describe('keysByPlace', () => {
  it('puts each key at its column, gaps left out', () => {
    const head = fileHead(grid)!;
    const columns = proposeColumns('machines', head);
    expect(keysByPlace(columns)).toEqual(['code', 'category', null, null]);
  });
});
