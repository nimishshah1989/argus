import { describe, expect, it } from 'vitest';
import type { Config } from '../../../api.js';
import { blankAdd, pastBody } from './model.js';

/** A breakdown added by hand prints its code in the log: the past route stores the code it is sent, as sent. */
describe('the code of a breakdown added by hand', () => {
  it('names the maintenance code beside the failure code', () => {
    const config = { timeZone: 'Asia/Kolkata', shifts: [] } as unknown as Config;
    const values = {
      ...blankAdd(config, new Date('2026-12-20T03:00:00Z')),
      machineId: 'm',
      stoppedAt: '09:00',
      problem: 'Hydraulic leak',
      downtimeMin: '30',
      breakdownCategory: 'M',
      failureComponent: 'HYD',
    };
    expect(pastBody(values, 'Asia/Kolkata').report).toMatchObject({
      failureComponent: 'HYD',
      maintCode: 'HYD',
    });
  });
});
