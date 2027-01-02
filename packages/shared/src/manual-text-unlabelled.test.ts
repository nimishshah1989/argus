import { describe, expect, it } from 'vitest';
import { alarmParts } from './manual-text.js';

// Made-up rows (2 Jan 2027). On many pages of a real manual the alarm table gives no "Troubleshooting:" label: the
// numbered lines after the cause are what to do. A numbered list of causes is still a cause.
describe('alarm rows with no steps label', () => {
  it('takes numbered lines that say what to do as steps', () => {
    const row = alarmParts(
      '3034 OIL PRESSURE LOW (A9.2) | 發生原因： 油壓不足。 Cause(s): Pump ran but the oil pressure switch did not close 1. Check the oil pump motor and its fuse 2. Press "RESET" key to cancel alarm',
    );
    expect(row?.cause).toBe('Pump ran but the oil pressure switch did not close');
    expect(row?.steps).toEqual([
      'Check the oil pump motor and its fuse',
      'Press "RESET" key to cancel alarm',
    ]);
  });

  it('keeps a numbered list of causes as the cause, with no steps', () => {
    const row = alarmParts(
      '3000 STOP OR OVERTRAVEL (A9.0) | Cause(s): 1. A stop button on the panel is pressed (X8.4=0). 2. An axis went past its hardware limit (X8.4=0).',
    );
    expect(row?.steps).toEqual([]);
    expect(row?.cause).toMatch(/stop button on the panel is pressed.*hardware limit/i);
  });

  it('leaves a row with a steps label as it was', () => {
    const row = alarmParts(
      '3040 TABLE NOT READY (A9.4) | Cause(s): Table down sensor off Troubleshooting: 1. Check the table down sensor 2. Press RESET key to cancel alarm',
    );
    expect(row?.cause).toBe('Table down sensor off');
    expect(row?.steps).toEqual(['Check the table down sensor', 'Press RESET key to cancel alarm']);
  });

  it('keeps a signal apart from the value before it when a scan lost one quote mark', () => {
    const row = alarmParts(
      '3100 GRIPPER SENSOR ERROR (A9.5) | Cause(s): GRIPPER SENSOR ERROR Troubleshooting: 1. Check gripper left and right same time 1"X21.0=X21.4=1 2. Press RESET key',
    );
    expect(row?.steps[0]).toBe('Check gripper left and right same time 1 X21.0=X21.4=1');
  });
});
