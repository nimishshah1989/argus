import { describe, it, expect } from 'vitest';
import type { Repeat } from '@uptimo/shared/plant-tasks';
import {
  assignFor,
  checklistProgress,
  endedBy,
  isoWeekday,
  nextOccurrence,
  occurrences,
  occursOn,
  splitAt,
  withoutDay,
} from '../src/plant-tasks/index.js';

const never = { never: true } as const;
const jan = { from: '2027-01-01', to: '2027-01-31' };

describe('plant task repeat (ADR 0450)', () => {
  it('knows the weekday of a plant day', () => {
    expect(isoWeekday('2027-02-01')).toBe(1); // a Monday
    expect(isoWeekday('2027-01-31')).toBe(7);
  });

  it('a one-off task happens once, on its start day', () => {
    const once: Repeat = { every: 'none' };
    expect(occurrences(once, '2027-01-05', jan)).toEqual(['2027-01-05']);
    expect(occurrences(once, '2027-02-05', jan)).toEqual([]);
    expect(nextOccurrence(once, '2027-01-05', '2027-01-06')).toBeNull();
  });

  it('every day, and every third day from the start', () => {
    expect(occurrences({ every: 'day', interval: 1, ends: never }, '2027-01-30', jan)).toEqual([
      '2027-01-30',
      '2027-01-31',
    ]);
    const third: Repeat = { every: 'day', interval: 3, ends: never };
    expect(occurrences(third, '2027-01-01', { from: '2027-01-01', to: '2027-01-10' })).toEqual([
      '2027-01-01',
      '2027-01-04',
      '2027-01-07',
      '2027-01-10',
    ]);
    // A window that opens after the start keeps the start's rhythm.
    expect(occurrences(third, '2027-01-01', { from: '2027-01-05', to: '2027-01-08' })).toEqual([
      '2027-01-07',
    ]);
  });

  it('weekly on chosen days, and every other week', () => {
    const monWed: Repeat = { every: 'week', interval: 1, days: [1, 3], ends: never };
    expect(occurrences(monWed, '2027-02-01', { from: '2027-02-01', to: '2027-02-10' })).toEqual([
      '2027-02-01',
      '2027-02-03',
      '2027-02-08',
      '2027-02-10',
    ]);
    const fortnight: Repeat = { every: 'week', interval: 2, days: [5], ends: never };
    expect(occurrences(fortnight, '2027-02-01', { from: '2027-02-01', to: '2027-02-28' })).toEqual([
      '2027-02-05',
      '2027-02-19',
    ]);
  });

  it('monthly on a date uses the last day of a shorter month', () => {
    const on31: Repeat = { every: 'month', interval: 1, on: { day: 31 }, ends: never };
    expect(occurrences(on31, '2027-01-31', { from: '2027-01-01', to: '2027-04-30' })).toEqual([
      '2027-01-31',
      '2027-02-28',
      '2027-03-31',
      '2027-04-30',
    ]);
  });

  it('monthly on the 2nd Tuesday and the last Friday', () => {
    const second: Repeat = { every: 'month', interval: 1, on: { nth: 2, weekday: 2 }, ends: never };
    expect(occurrences(second, '2027-02-01', { from: '2027-02-01', to: '2027-03-31' })).toEqual([
      '2027-02-09',
      '2027-03-09',
    ]);
    const lastFri: Repeat = {
      every: 'month',
      interval: 1,
      on: { nth: -1, weekday: 5 },
      ends: never,
    };
    expect(occurrences(lastFri, '2027-02-01', { from: '2027-02-01', to: '2027-03-31' })).toEqual([
      '2027-02-26',
      '2027-03-26',
    ]);
  });

  it('every three months keeps the start month', () => {
    const quarterly: Repeat = { every: 'month', interval: 3, on: { day: 10 }, ends: never };
    expect(occurrences(quarterly, '2027-01-10', { from: '2027-01-01', to: '2027-12-31' })).toEqual([
      '2027-01-10',
      '2027-04-10',
      '2027-07-10',
      '2027-10-10',
    ]);
  });

  it('ends on a day, or after so many times', () => {
    const untilDay: Repeat = { every: 'day', interval: 1, ends: { until: '2027-01-03' } };
    expect(occurrences(untilDay, '2027-01-01', jan)).toEqual([
      '2027-01-01',
      '2027-01-02',
      '2027-01-03',
    ]);
    const three: Repeat = { every: 'week', interval: 1, days: [1], ends: { count: 3 } };
    expect(occurrences(three, '2027-02-01', { from: '2027-02-01', to: '2027-12-31' })).toEqual([
      '2027-02-01',
      '2027-02-08',
      '2027-02-15',
    ]);
    // A window that starts late still counts from the series' start.
    expect(occurrences(three, '2027-02-01', { from: '2027-02-10', to: '2027-12-31' })).toEqual([
      '2027-02-15',
    ]);
    expect(endedBy(three, '2027-02-01', '2027-02-16')).toBe(true);
  });

  it('a day taken out is skipped but still uses up a count', () => {
    const three: Repeat = { every: 'day', interval: 1, ends: { count: 3 } };
    const skipped = withoutDay(three, '2027-01-02');
    expect(occurrences(skipped, '2027-01-01', jan)).toEqual(['2027-01-01', '2027-01-03']);
    expect(occursOn(skipped, '2027-01-02', '2027-01-02')).toBe(false);
    expect(withoutDay(withoutDay(three, '2027-01-02'), '2027-01-02')).toEqual(skipped);
  });

  it('this and all future ones splits a series and shares its count', () => {
    const five = { every: 'day', interval: 1, ends: { count: 5 } } as const;
    const { before, afterEnds } = splitAt(five, '2027-01-01', '2027-01-03');
    expect(before.ends).toEqual({ until: '2027-01-02' });
    expect(afterEnds).toEqual({ count: 3 });
    expect(occurrences(before, '2027-01-01', jan)).toEqual(['2027-01-01', '2027-01-02']);
    const open = splitAt({ every: 'day', interval: 1, ends: never }, '2027-01-01', '2027-01-03');
    expect(open.afterEnds).toEqual(never);
  });

  it('never loops past five years on a wide window', () => {
    const daily: Repeat = { every: 'day', interval: 1, ends: never };
    const list = occurrences(daily, '2027-01-01', { from: '2027-01-01', to: '2099-12-31' });
    expect(list.length).toBeLessThanOrEqual(5 * 366 * 4 + 1);
  });
});

describe('who gets the day of a repeating task', () => {
  const active = new Set(['a', 'b']);
  it('gives it to the person, then the backup, then nobody', () => {
    expect(assignFor({ assigneeId: 'a', backupId: 'b', away: new Set(), active })).toEqual({
      personId: 'a',
      reason: 'assignee',
    });
    expect(assignFor({ assigneeId: 'a', backupId: 'b', away: new Set(['a']), active })).toEqual({
      personId: 'b',
      reason: 'backup',
    });
    expect(
      assignFor({ assigneeId: 'a', backupId: 'b', away: new Set(['a', 'b']), active }),
    ).toEqual({
      personId: null,
      reason: 'bothAway',
    });
    expect(assignFor({ assigneeId: 'a', backupId: null, away: new Set(['a']), active })).toEqual({
      personId: null,
      reason: 'assigneeAway',
    });
    expect(assignFor({ assigneeId: null, backupId: null, away: new Set(), active })).toEqual({
      personId: null,
      reason: 'noneNamed',
    });
  });
  it('treats a person who has left as away', () => {
    expect(assignFor({ assigneeId: 'gone', backupId: 'b', away: new Set(), active }).personId).toBe(
      'b',
    );
  });
  it('counts answered checklist points', () => {
    expect(checklistProgress([{ ok: true }, { ok: false }, { ok: null }, {}])).toEqual({
      done: 2,
      total: 4,
      complete: false,
    });
    expect(checklistProgress([]).complete).toBe(true);
  });
});
