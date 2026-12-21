import { describe, expect, it } from 'vitest';
import { parseArgs, rollRows } from './people-hr.js';

/** Invented names only. */
describe('people:hr arguments', () => {
  it('needs the roll, the plant and the operator', () => {
    const args = parseArgs([
      'roll.xlsx',
      '--tenant',
      'cosmos',
      '--operator',
      'me',
      '--cell-phones',
    ]);
    expect(args).toMatchObject({
      file: 'roll.xlsx',
      tenant: 'cosmos',
      operator: 'me',
      answers: null,
    });
    expect(args.flags.has('--cell-phones')).toBe(true);
    expect(() => parseArgs(['roll.xlsx', '--tenant', 'cosmos'])).toThrow(/usage/);
    expect(() =>
      parseArgs(['roll.xlsx', '--tenant', 'cosmos', '--operator', 'me', '--wipe']),
    ).toThrow(/unknown flag/);
  });
});

describe('rollRows', () => {
  it('reads the sheet with an Emp ID column, whatever comes above it', () => {
    const rows = rollRows({
      Notes: [['nothing here']],
      Sheet1: [
        ['On roll', null],
        ['Sr No', 'Emp ID', 'Name', 'Department', 'Designation'],
        [1, 501, 'Quentin Varkey', 'Maintenance', 'Technician'],
        [2, null, '', '', ''],
      ],
    });
    expect(rows).toEqual([
      {
        empId: '501',
        name: 'Quentin Varkey',
        department: 'Maintenance',
        designation: 'Technician',
      },
    ]);
  });

  it('refuses a workbook with no Emp ID column', () => {
    expect(() => rollRows({ Sheet1: [['Name']] })).toThrow(/Emp ID/);
  });
});
