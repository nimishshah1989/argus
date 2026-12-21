import { describe, expect, it } from 'vitest';
import { workbookSheets } from '../src/index.js';
import { EXPORT_DATA } from './answer-key/workbook-export.js';

// Bhaven's review row 66 (21 Dec export): the old export lists the Robot on the CNC master as segment CNC, category
// Robot. The plant keeps it in a Robot segment of its own, which no register sheet named, so the new export lost it.
describe('the Robot on the workbook', () => {
  it('is listed on the CNC master as the old export listed it', () => {
    const machines = EXPORT_DATA.data.machines;
    const robot = {
      ...machines[0]!,
      id: 'robot-1',
      code: 'ROBOT-1',
      segment: 'Robot',
      category: 'Robot',
    };
    const data = { ...EXPORT_DATA, data: { ...EXPORT_DATA.data, machines: [...machines, robot] } };
    const cnc = workbookSheets(data).find((sheet) => sheet.name === 'CNC Machine Master')!;
    const row = cnc.rows.find((cells) => cells[1] === 'ROBOT-1');
    expect(row?.slice(1, 4)).toEqual(['ROBOT-1', 'CNC', 'Robot']);
  });
});
