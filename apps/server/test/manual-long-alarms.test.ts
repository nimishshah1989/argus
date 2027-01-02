import { alarmParts } from '@uptimo/shared/manual-text';
import { describe, expect, it } from 'vitest';
import { codeRows } from '../src/modules/ai/manuals/codes.js';
import { groundManualAnswer } from '../src/modules/ai/manuals/features.js';

// Made-up rows (2 Jan 2027). The reader repeats a merged code cell, so a row can start with its code cell twice; a
// step of the alarm above that slipped into such a row must still go back.
const TABLE = [
  '| 3090 GRIPPER NOT READY (A7.2) | 3090 GRIPPER NOT READY (A7.2) | Cause(s): GRIPPER NOT READY Troubleshooting: 40 TOOLS: 1. GRIPPER NOT AT MIDDLE 80 TOOLS 1. GRIPPER NOT TURNED TO RACK SIDE 2. GRIPPER NOT AT HOME |',
  '| 3095 RACK DOOR NOT OPEN (A7.3) | 3095 RACK DOOR NOT OPEN (A7.3) | 3. GRIPPER NOT RETRACTED 發生原因： 門檢知信號未被檢知。 Cause(s): RACK DOOR NOT OPEN Troubleshooting: 1. Check if door sensor or its wiring is damaged |',
].join('\n');

describe('long alarms keep every step', () => {
  it('gives a slipped step back even when the next row repeats its code cell', () => {
    const rows = Object.fromEntries(codeRows(TABLE).map((r) => [r.code, alarmParts(r.body)]));
    expect(rows['3090']?.steps).toEqual([
      '40 tools: Gripper not at middle',
      '80 tools: Gripper not turned to rack side',
      '80 tools: Gripper not at home',
      '80 tools: Gripper not retracted',
    ]);
    expect(rows['3095']?.cause).toBe('Rack door not open');
    expect(rows['3095']?.steps).toEqual(['Check if door sensor or its wiring is damaged']);
  });

  it('shows up to 10 grounded steps, so an alarm with 9 checks is not cut short', () => {
    const doc = '00000000-0000-4000-8000-000000000001';
    const body = Array.from(
      { length: 9 },
      (_, i) => `Step ${i + 1} check gripper sensor number ${i + 1} now.`,
    ).join(' ');
    const g = groundManualAnswer(
      {
        found: true,
        safety: [],
        steps: Array.from({ length: 9 }, (_, i) => ({
          key: 'P1',
          text: `Check gripper sensor ${i + 1}.`,
          quote: `check gripper sensor number ${i + 1} now`,
        })),
      },
      { passages: { P1: { documentId: doc, title: 'Manual', page: 3, body } }, closest: [] },
    );
    expect((g.output as unknown as { steps: unknown[] }).steps).toHaveLength(9);
  });
});
