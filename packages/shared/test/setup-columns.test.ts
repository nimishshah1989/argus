import { describe, expect, it } from 'vitest';
import {
  columnsHeader,
  frequencyDays,
  guessColumns,
  missingColumns,
  readColumnsHeader,
} from '../src/setup-columns.js';

const keys = (step: Parameters<typeof guessColumns>[0], headings: string[], values?: string[][]) =>
  guessColumns(step, headings, values).map((g) => g.key);

describe('guessColumns', () => {
  it("reads a plant's own PM schedule headings", () => {
    expect(
      keys('pm-plans', ['Sr. No.', 'M/c No.', 'Category', 'PM Freq', 'Plan Dt', 'Remarks']),
    ).toEqual([null, 'machineCode', 'category', 'intervalDays', null, null]);
    expect(keys('pm-plans', ['Last PM Date'])).toEqual(['lastDoneOn']);
  });

  it('reads a machine list with short forms', () => {
    expect(
      keys('machines', ['Machine No', 'Machine Type', 'Make', 'Model No.', 'YOM', 'Location']),
    ).toEqual(['code', 'category', 'make', 'model', 'year', 'location']);
  });

  it("marks the template's own heading as exact, required star and case ignored", () => {
    const [first, second] = guessColumns('machines', ['machine CODE *', 'Cell']);
    expect(first).toEqual({ key: 'code', exact: true });
    expect(second).toEqual({ key: 'cell', exact: true });
  });

  it('gives each template column to one file column only, best name first', () => {
    expect(keys('machines', ['Machine', 'Machine Code'])).toEqual([null, 'code']);
  });

  it('leaves out a column that only counts the rows, whatever its heading', () => {
    expect(
      keys(
        'machines',
        ['Code', 'Machine code'],
        [
          ['1', '2', '3'],
          ['VC-1', 'VC-2', 'VC-3'],
        ],
      ),
    ).toEqual([null, 'code']);
  });

  it('leaves out what names nothing', () => {
    expect(keys('shifts', ['Supervisor', ''])).toEqual([null, null]);
  });

  it('reads people and checklist headings', () => {
    expect(keys('people', ['Employee Name', 'Designation', 'Mobile No', 'Dept'])).toEqual([
      'name',
      'title',
      'phone',
      'team',
    ]);
    expect(
      keys('pm-checklists', ['Machine Type', 'Check Point', 'Mandatory', 'UOM', 'Min', 'Max']),
    ).toEqual(['category', 'point', 'mandatory', 'unit', 'min', 'max']);
  });
});

describe('frequencyDays', () => {
  it('reads the words plants write for how often', () => {
    expect(frequencyDays('Monthly')).toBe(30);
    expect(frequencyDays('Q')).toBe(90);
    expect(frequencyDays('H')).toBe(180);
    expect(frequencyDays('Half-yearly')).toBe(180);
    expect(frequencyDays('Every 2 weeks')).toBe(14);
    expect(frequencyDays('6 months')).toBe(180);
    expect(frequencyDays('Yearly')).toBe(365);
    expect(frequencyDays('soon')).toBeNull();
  });
});

describe('the column choice header', () => {
  it('round-trips and refuses unknown keys', () => {
    const chosen = ['code', null, 'cell'];
    expect(readColumnsHeader('machines', columnsHeader(chosen))).toEqual(chosen);
    expect(readColumnsHeader('machines', 'code,password')).toBeNull();
  });

  it('names a required column nobody chose', () => {
    expect(missingColumns('shifts', ['code', 'name', 'startsAt'])).toEqual(['Ends at']);
  });
});
