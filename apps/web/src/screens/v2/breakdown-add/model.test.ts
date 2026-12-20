import { describe, expect, it } from 'vitest';
import type { Config } from '../../../api.js';
import { addReady, blankAdd, pastBody, plantInstant, typedMinutes } from './model.js';

const config = {
  timeZone: 'Asia/Kolkata',
  shifts: [
    { code: 'A', name: 'First', starts_at: '06:00', ends_at: '14:00', crosses_midnight: false },
  ],
} as unknown as Config;

const filled = () => ({
  ...blankAdd(config, new Date('2026-12-20T03:00:00Z')),
  machineId: '00000000-0000-4000-8000-000000000001',
  stoppedAt: '10:15',
  problem: '  Spindle noise  ',
  downtimeMin: '90',
  responseMin: '20',
  repairMin: '60',
  breakdownCategory: 'M',
  failureComponent: 'SPINDLE',
  doneBy: ['00000000-0000-4000-8000-000000000002', '', ''],
  shiftCode: 'A',
});

/** Bhaven's review row 58: a breakdown added by hand from the Breakdown log. */
describe('adding a breakdown by hand', () => {
  it('starts blank on the plant day, the shift left to the time it stopped', () => {
    const blank = blankAdd(config, new Date('2026-12-20T03:00:00Z'));
    expect(blank.date).toBe('2026-12-20');
    expect(blank.shiftCode).toBe('');
    expect(addReady(blank)).toBe(false);
  });

  it('asks for what the old form marked required', () => {
    expect(addReady(filled())).toBe(true);
    expect(addReady({ ...filled(), stoppedAt: '' })).toBe(false);
    expect(addReady({ ...filled(), downtimeMin: '' })).toBe(false);
    expect(addReady({ ...filled(), failureComponent: '' })).toBe(false);
    expect(addReady({ ...filled(), doneBy: ['', '', ''] })).toBe(true);
  });

  it('reads the date and time on the plant clock', () => {
    expect(plantInstant('2026-12-20', '10:15', 'Asia/Kolkata').toISOString()).toBe(
      '2026-12-20T04:45:00.000Z',
    );
    expect(plantInstant('2026-12-21', '00:30', 'Asia/Kolkata').toISOString()).toBe(
      '2026-12-20T19:00:00.000Z',
    );
  });

  it('sends the stop, the start after the response and the run after the downtime, with the report', () => {
    const body = pastBody(filled(), 'Asia/Kolkata');
    expect(body.reportedAt).toBe('2026-12-20T04:45:00.000Z');
    expect(body.workStartedAt).toBe('2026-12-20T05:05:00.000Z');
    expect(body.runningAt).toBe('2026-12-20T06:15:00.000Z');
    expect(body.problem).toBe('Spindle noise');
    expect(body.report).toMatchObject({
      downtimeMin: 90,
      responseMin: 20,
      repairMin: 60,
      breakdownCategory: 'M',
      failureComponent: 'SPINDLE',
      date: '2026-12-20',
      shiftCode: 'A',
      doneByPersonIds: ['00000000-0000-4000-8000-000000000002'],
    });
    expect(body.report.problem).toBeUndefined();
  });

  it('leaves the work start out when the response is longer than the downtime', () => {
    expect(pastBody({ ...filled(), responseMin: '200' }, 'Asia/Kolkata').workStartedAt).toBe(
      undefined,
    );
    expect(typedMinutes('abc')).toBeNull();
    expect(typedMinutes('-4')).toBeNull();
  });
});
