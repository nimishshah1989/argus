// ADR 0098: the next-best days for a refused PM date, as a pure rule. March 2027 starts on a Monday, so the 10th
// is a Wednesday, the 13th a Saturday and the 14th a Sunday.
import { describe, expect, it } from 'vitest';
import { addDays } from '@uptimo/shared';
import { canSuggestPmDate } from '../src/pm-lifecycle.js';
import {
  pmDayBlock,
  pmNextBest,
  pmNextBestWindow,
  type PmDayFacts,
  type PmNextBestInput,
} from '../src/pm-next-best.js';
import type { ActorContext } from '../src/types.js';

const TODAY = '2027-03-01';
const WED = '2027-03-10';

const free = (day: string, over: Partial<PmDayFacts> = {}): PmDayFacts => ({
  day,
  plantPms: 0,
  cellPms: 0,
  freePeople: 2,
  ...over,
});

/** Every day of the wide window, free unless `over` says otherwise. */
function input(
  refusedOn: string,
  toleranceDays: number,
  over: Record<string, Partial<PmDayFacts>> = {},
  rest: Partial<PmNextBestInput> = {},
): PmNextBestInput {
  const window = pmNextBestWindow(refusedOn, toleranceDays);
  const days: PmDayFacts[] = [];
  for (let day = window.from; day <= window.to; day = addDays(day, 1))
    days.push(free(day, over[day]));
  return {
    refusedOn,
    today: TODAY,
    toleranceDays,
    days,
    machinePmDays: [],
    openBreakdowns: [],
    ...rest,
  };
}

const daysOf = (result: ReturnType<typeof pmNextBest>): string[] =>
  result.found ? result.suggestions.map((s) => s.day) : [];

describe('pmNextBest', () => {
  it('offers the three cheapest days inside the tolerance: 10 a day, 1 more when earlier', () => {
    const result = pmNextBest(input(WED, 2));
    expect(result).toMatchObject({ found: true, wide: false });
    // +1 costs 10, -1 costs 11, +2 costs 20, -2 costs 21: the fourth is left out.
    expect(daysOf(result)).toEqual(['2027-03-11', '2027-03-09', '2027-03-12']);
    if (!result.found) throw new Error('expected days');
    expect(result.suggestions.map((s) => s.cost)).toEqual([10, 11, 20]);
    expect(result.suggestions[1]).toMatchObject({
      shiftDays: -1,
      earlier: true,
      saturday: false,
      outsideTolerance: false,
      plantPms: 0,
      freePeople: 2,
    });
    expect(result.suggestions[0]).toMatchObject({ shiftDays: 1, earlier: false });
  });

  it('charges 3 more for a Saturday and never offers a Sunday or the refused date', () => {
    const friday = '2027-03-12';
    const result = pmNextBest(input(friday, 2));
    // Thursday before costs 11, Saturday after 13, Wednesday before 21; Sunday the 14th is no working day.
    expect(daysOf(result)).toEqual(['2027-03-11', '2027-03-13', '2027-03-10']);
    if (!result.found) throw new Error('expected days');
    expect(result.suggestions[1]).toMatchObject({ saturday: true, cost: 13 });
    expect(daysOf(result)).not.toContain(friday);
  });

  it('offers no day that is today or earlier', () => {
    const result = pmNextBest(input(WED, 2, {}, { today: '2027-03-09' }));
    expect(daysOf(result)).toEqual(['2027-03-11', '2027-03-12']);
  });

  it('does not offer a day the caller gave no facts for', () => {
    const base = input(WED, 2);
    const result = pmNextBest({ ...base, days: base.days.filter((d) => d.day !== '2027-03-11') });
    expect(daysOf(result)).toEqual(['2027-03-09', '2027-03-12', '2027-03-08']);
  });

  it('widens to three times the tolerance only when nothing inside it is free', () => {
    const full = { plantPms: 1 };
    const taken = {
      '2027-03-08': full,
      '2027-03-09': full,
      '2027-03-11': full,
      '2027-03-12': full,
    };
    const result = pmNextBest(input(WED, 2, taken));
    expect(result).toMatchObject({ found: true, wide: true });
    // Saturday +3 costs 33, Saturday -4 costs 44, Monday +5 costs 50; Sunday -3 and Sunday +4 are no working days.
    expect(daysOf(result)).toEqual(['2027-03-13', '2027-03-06', '2027-03-15']);
    if (!result.found) throw new Error('expected days');
    expect(result.suggestions.every((s) => s.outsideTolerance)).toBe(true);

    // One free day inside the tolerance is enough to stay inside it.
    const { '2027-03-12': _freed, ...rest } = taken;
    const near = pmNextBest(input(WED, 2, rest));
    expect(near).toMatchObject({ found: true, wide: false });
    expect(daysOf(near)).toEqual(['2027-03-12']);
  });

  it('says why when nothing is free', () => {
    const base = input(WED, 1);
    const all = pmNextBest({
      ...base,
      days: base.days.map((d) => ({ ...d, plantPms: d.day < WED ? 1 : 0, freePeople: 0 })),
    });
    // The wide window is the 7th to the 13th: Monday and Tuesday are full, Thursday to Saturday have nobody.
    expect(all).toEqual({
      found: false,
      reason: 'all_taken',
      blockedBy: { machine_down: 0, machine_pm_near: 0, cell_busy: 0, day_full: 2, nobody_free: 3 },
    });
    const past = pmNextBest({ ...base, today: '2027-04-01' });
    expect(past).toMatchObject({ found: false, reason: 'no_working_day' });
  });

  it('honours the plant’s own daily limit and working days', () => {
    const two = pmNextBest(input(WED, 1, { '2027-03-11': { plantPms: 1 } }, { cap: 2 }));
    expect(daysOf(two)).toEqual(['2027-03-11', '2027-03-09']);
    const sunday = pmNextBest(input('2027-03-13', 1, {}, { workingDays: [0, 1, 2, 3, 4, 5] }));
    expect(daysOf(sunday)).toEqual(['2027-03-14', '2027-03-12']);
  });
});

describe('pmDayBlock: every reason a working day is not free', () => {
  const base = { today: TODAY, machinePmDays: [], openBreakdowns: [] };
  const day = '2027-03-11';

  it('a free day has no block', () => {
    expect(pmDayBlock(free(day), base)).toBeNull();
  });

  it('day_full: the plant is at its daily PM limit', () => {
    expect(pmDayBlock(free(day, { plantPms: 1 }), base)).toBe('day_full');
    expect(pmDayBlock(free(day, { plantPms: 1 }), { ...base, cap: 2 })).toBeNull();
  });

  it('cell_busy: another PM in the same cell, whatever the limit', () => {
    expect(pmDayBlock(free(day, { plantPms: 1, cellPms: 1 }), { ...base, cap: 5 })).toBe(
      'cell_busy',
    );
  });

  it('nobody_free: no maintenance person is free', () => {
    expect(pmDayBlock(free(day, { freePeople: 0 }), base)).toBe('nobody_free');
  });

  it('machine_pm_near: the machine has another PM less than 14 days away, before or after', () => {
    expect(pmDayBlock(free(day), { ...base, machinePmDays: ['2027-03-24'] })).toBe(
      'machine_pm_near',
    );
    expect(pmDayBlock(free(day), { ...base, machinePmDays: ['2027-02-26'] })).toBe(
      'machine_pm_near',
    );
    expect(pmDayBlock(free(day), { ...base, machinePmDays: ['2027-03-25'] })).toBeNull();
    expect(pmDayBlock(free(day), { ...base, machinePmDays: ['2027-02-25'] })).toBeNull();
  });

  it('machine_down: an open breakdown expected back that day or later', () => {
    const down = (expectedOn: string | null) => ({ ...base, openBreakdowns: [{ expectedOn }] });
    expect(pmDayBlock(free(day), down('2027-03-11'))).toBe('machine_down');
    expect(pmDayBlock(free(day), down('2027-03-20'))).toBe('machine_down');
    expect(pmDayBlock(free(day), down('2027-03-10'))).toBeNull();
  });

  it('machine_down without a usable expected day: today and the next two days only', () => {
    const down = (expectedOn: string | null) => ({ ...base, openBreakdowns: [{ expectedOn }] });
    expect(pmDayBlock(free('2027-03-03'), down(null))).toBe('machine_down');
    expect(pmDayBlock(free('2027-03-04'), down(null))).toBeNull();
    // An expected day that has passed says nothing any more.
    expect(pmDayBlock(free('2027-03-03'), down('2027-02-20'))).toBe('machine_down');
    expect(pmDayBlock(free('2027-03-04'), down('2027-02-20'))).toBeNull();
  });

  it('reports the first reason in the fixed order', () => {
    const everything = free(day, { plantPms: 3, cellPms: 1, freePeople: 0 });
    expect(
      pmDayBlock(everything, {
        today: TODAY,
        machinePmDays: [day],
        openBreakdowns: [{ expectedOn: day }],
      }),
    ).toBe('machine_down');
    expect(pmDayBlock(everything, { ...base, machinePmDays: [day] })).toBe('machine_pm_near');
    expect(pmDayBlock(everything, base)).toBe('cell_busy');
  });
});

describe('canSuggestPmDate', () => {
  const ctx = (role: ActorContext['role'], cell: string | null = null): ActorContext => ({
    role,
    loginId: 'login',
    personId: null,
    shared: false,
    cell,
  });

  it('lets every reader ask, and a supervisor with a cell only for that cell', () => {
    for (const role of ['technician', 'supervisor', 'head', 'plant_head', 'admin'] as const)
      expect(canSuggestPmDate(ctx(role), 'Cell 1'), role).toBe(true);
    expect(canSuggestPmDate(ctx('operator'), 'Cell 1')).toBe(false);
    expect(canSuggestPmDate(ctx('supervisor', 'Cell 1'), 'Cell 1')).toBe(true);
    expect(canSuggestPmDate(ctx('supervisor', 'Cell 9'), 'Cell 1')).toBe(false);
    expect(canSuggestPmDate(ctx('supervisor', 'Cell 9'), null)).toBe(false);
  });
});
