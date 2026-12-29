import { describe, expect, it } from 'vitest';
import { readTable } from '../src/modules/imports/setup/file.js';

const own = [
  ['Sr. No.', 'M/c No.', 'PM Freq', 'Plan Dt', 'Remarks'],
  [1, 'TC-03', 'Q', '06/01/27', 'check belt'],
  [2, 'VC-11', 'Monthly', '12/01/27', ''],
];

describe("readTable with the person's column choice", () => {
  it("is refused without a choice: the headings are not the template's", () => {
    expect(readTable('pm-plans', own)).toHaveProperty('problem');
  });

  it('reads only the chosen columns, frequency words as days and short years', () => {
    const table = readTable('pm-plans', own, [
      null,
      'machineCode',
      'intervalDays',
      'lastDoneOn',
      null,
    ]);
    if ('problem' in table) throw new Error(table.problem);
    expect(table.headers).toEqual(['Machine code', 'Every (days)', 'Last done on']);
    expect(table.rows.map((r) => [r.values, r.problem])).toEqual([
      [{ machineCode: 'TC-03', intervalDays: '90', lastDoneOn: '2027-01-06' }, null],
      [{ machineCode: 'VC-11', intervalDays: '30', lastDoneOn: '2027-01-12' }, null],
    ]);
  });

  it('refuses a column read twice and a required column left out', () => {
    const twice = readTable('pm-plans', own, [null, 'machineCode', 'machineCode']);
    expect(twice).toEqual({ problem: expect.stringContaining('both read as "Machine code"') });
    const shifts = readTable(
      'shifts',
      [
        ['A', 'B'],
        ['1', 'First'],
      ],
      ['code', 'name'],
    );
    expect(shifts).toEqual({ problem: expect.stringContaining('"Starts at"') });
  });
});
