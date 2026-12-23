import { describe, expect, it } from 'vitest';
import type { PmPlanReply } from '@uptimo/shared';
import { daysOf, frequencyOf, plansOf, suggestDates } from './pm-frequency.js';

const M = '00000000-0000-4000-8000-000000000001';
const plan = (over: Partial<PmPlanReply>): PmPlanReply =>
  ({
    id: '00000000-0000-4000-8000-0000000000b1',
    title: 'Preventive maintenance',
    machineId: null,
    category: null,
    intervalDays: 91,
    meterInterval: null,
    meterTolerance: null,
    lastMeterReading: null,
    lastDoneOn: null,
    checklist: [],
    active: true,
    createdAt: '2026-01-01T00:00:00.000Z',
    ...over,
  }) as PmPlanReply;

describe("a machine's PM frequency (review PM27)", () => {
  it('names the old options and calls any other number custom', () => {
    expect(frequencyOf(90, null)).toBe('threeMonths');
    // a plan loaded a day or two off a step still reads as that step (23 Dec check: 90 read "Custom")
    expect(frequencyOf(91, null)).toBe('threeMonths');
    expect(frequencyOf(182, null)).toBe('sixMonths');
    expect(frequencyOf(8, null)).toBe('custom');
    expect(frequencyOf(7, null)).toBe('week');
    expect(frequencyOf(45, null)).toBe('custom');
    expect(frequencyOf(null, 91)).toBe('default');
  });

  it('turns a choice into days: the category plan for default, a whole positive number for custom', () => {
    expect(daysOf('month', null, null)).toBe(30);
    expect(daysOf('default', null, 182)).toBe(182);
    expect(daysOf('custom', 45, null)).toBe(45);
    expect(daysOf('custom', 0, null)).toBeNull();
    expect(daysOf('custom', 2.5, null)).toBeNull();
  });

  it("finds the machine's own active plan and its category's fallback", () => {
    const own = plan({
      id: '00000000-0000-4000-8000-0000000000b2',
      machineId: M,
      intervalDays: 30,
    });
    const off = plan({ id: '00000000-0000-4000-8000-0000000000b3', machineId: M, active: false });
    const cat = plan({ category: 'VMC', intervalDays: 182 });
    expect(plansOf([off, cat, own], M, 'vmc')).toEqual({ own, fallback: cat });
    expect(plansOf([off], M, 'VMC')).toEqual({ own: null, fallback: null });
  });

  it('counts on from the later of the last PM done and the last date planned, off Sundays', () => {
    const dates = suggestDates({
      intervalDays: 91,
      today: '2027-01-04',
      lastDoneOn: '2026-12-01',
      dates: [{ plannedOn: '2027-03-02', doneOn: null, stage: 'proposed' }],
    });
    // 2027-03-02 + 91 = 2027-06-01 (Tue), + 91 = 2027-08-31 (Tue), + 91 = 2027-11-30, then past a year from today
    expect(dates).toEqual(['2027-06-01', '2027-08-31', '2027-11-30']);
    const sunday = suggestDates({
      intervalDays: 7,
      today: '2027-01-04',
      lastDoneOn: '2027-01-03',
      dates: [],
      limit: 1,
    });
    // 2027-01-10 is a Sunday: the PM goes to Monday
    expect(sunday).toEqual(['2027-01-11']);
  });

  it('counts on from a date that already has people on it or is being worked (23 Dec check)', () => {
    for (const stage of ['assigned', 'in_progress'] as const) {
      const dates = suggestDates({
        intervalDays: 30,
        today: '2026-12-23',
        lastDoneOn: '2026-11-25',
        dates: [{ plannedOn: '2026-12-25', doneOn: null, stage }],
        limit: 1,
      });
      // from 25 Dec, not from the last PM done: 25 Dec + 30 = 24 Jan 2027 (a Sunday), so Monday 25 Jan
      expect(dates).toEqual(['2027-01-25']);
    }
  });

  it('offers nothing near a date already planned, and nothing on or before today', () => {
    const dates = suggestDates({
      intervalDays: 30,
      today: '2027-01-04',
      lastDoneOn: null,
      dates: [
        { plannedOn: '2027-02-04', doneOn: null, stage: 'confirmed' },
        { plannedOn: '2026-12-20', doneOn: '2026-12-21', stage: 'done' },
      ],
      limit: 2,
    });
    expect(dates).toEqual(['2027-03-06', '2027-04-05']);
    expect(
      suggestDates({
        intervalDays: 30,
        today: '2027-01-04',
        lastDoneOn: null,
        dates: [],
        limit: 1,
      }),
    ).toEqual(['2027-02-03']);
  });
});
