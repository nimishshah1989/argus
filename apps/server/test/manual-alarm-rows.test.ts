import { alarmParts } from '@uptimo/shared/manual-text';
import { describe, expect, it } from 'vitest';
import { codeRows } from '../src/modules/ai/manuals/codes.js';

// Made-up rows shaped like a bilingual alarm table as the reader returns it (2 Jan 2027): the Chinese cause and
// steps come before the English, a step can name its magazine size ("1.80TOOL"), and the last step of one alarm can
// land at the top of the next alarm's row.
const TABLE = [
  '| 3090 GRIPPER NOT READY (A7.2) | 發生原因： 夾爪位置不正確。 Cause(s): GRIPPER NOT READY 處理方式： 40 TOOLS: 1. 夾爪不在中位。 2. 夾爪不在縮回。 Troubleshooting: 40 TOOLS: 1. GRIPPER NOT AT MIDDLE 2. GRIPPER NOT AT HOME POSITION 80 TOOLS 1. GRIPPER NOT TURNED TO RACK SIDE |',
  '| 3095 RACK DOOR NOT OPEN (A7.3) | 2. GRIPPER NOT RETRACTED 發生原因： 門檢知信號未被檢知。 Cause(s): RACK DOOR NOT OPEN 處理方式： 1. 檢查門感應器。 Troubleshooting: 1. Check if door sensor or its wiring is damaged 2. Check if the sensor bracket is loose |',
  '| 3100 GRIPPER SENSOR ERROR (A7.4) | 發生原因： 檢知信號同時為"1"。 Cause(s): GRIPPER SENSOR ERROR 處理方式： 1.80TOOL時檢查 "1" X21.0=X21.4=1。 2.40TOOL時檢查 "1" X21.2=X21.4=1。 3.檢查 "1" X22.6=X23.0=1。 Troubleshooting: 1.80 TOOL Check gripper middle and gripper left same time "1" X21.0=X21.4=1 2.40 TOOL Check gripper middle and gripper right same time "1" X21.2=X21.4=1 3.Gripper in and out same time "1" X22.6=X23.0=1 |',
].join('\n');

const parts = () => Object.fromEntries(codeRows(TABLE).map((r) => [r.code, alarmParts(r.body)]));

describe('alarm rows as the reader returns them', () => {
  it('gives a step that slipped into the next row back to its own alarm', () => {
    const rows = parts();
    expect(rows['3090']?.steps).toEqual([
      '40 tools: Gripper not at middle',
      '40 tools: Gripper not at home position',
      '80 tools: Gripper not turned to rack side',
      '80 tools: Gripper not retracted',
    ]);
    expect(rows['3095']?.cause).toBe('Rack door not open');
    expect(rows['3095']?.steps).toEqual([
      'Check if door sensor or its wiring is damaged',
      'Check if the sensor bracket is loose',
    ]);
  });

  it('ends the cause where the Chinese steps begin, and keeps steps that name a magazine size', () => {
    const row = parts()['3100'];
    expect(row?.cause).toBe('Gripper sensor error');
    expect(row?.steps).toHaveLength(3);
    expect(row?.steps[0]).toMatch(/^\(80-tool magazine\) Check gripper middle .*X21\.0=X21\.4=1$/);
    expect(row?.steps[1]).toMatch(/^\(40-tool magazine\) Check gripper middle and gripper right/);
    expect(row?.steps[2]).toMatch(/^Gripper in and out same time/);
  });
});
