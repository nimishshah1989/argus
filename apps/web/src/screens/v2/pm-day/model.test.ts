import { describe, expect, it } from 'vitest';
import type { PmDayReply } from '@uptimo/shared/pm-day';
import type { ActorContext } from '@uptimo/domain';
import { pmDate } from '../pm-dates/sample.js';
import {
  barOf,
  dayTiles,
  freeText,
  hoursText,
  isDay,
  movable,
  staffable,
  wayBack,
} from './model.js';
import { PM_DAY_SAMPLE as sample } from './sample.js';

const t = (key: string, values?: Record<string, string | number>) =>
  values ? `${key} ${Object.values(values).join('/')}` : key;
const tile = (reply: PmDayReply, id: string) => dayTiles(reply, t).find((one) => one.id === id)!;
const actor = (role: ActorContext['role']): ActorContext => ({
  role,
  loginId: 'l1',
  personId: 'p1',
  shared: false,
  cell: null,
});

describe('PM day page', () => {
  it('counts working time in hours, never in days', () => {
    expect([45, 60, 90, 3150].map(hoursText)).toEqual([
      '45 min',
      '1 h',
      '1 h 30 min',
      '52 h 30 min',
    ]);
  });

  it('opens only a real day', () => {
    expect(['2026-12-28', '2026-02-31', 'today', undefined].map(isDay)).toEqual([
      true,
      false,
      false,
      false,
    ]);
  });

  it('prints the PMs, their time, who is on one and the team’s free hours, naming what is not in them', () => {
    expect(tile(sample, 'pmday.pms')).toMatchObject({
      value: '3',
      sub: 'pmday.fig.pms.sub 1',
      status: 'watch',
    });
    expect(tile(sample, 'pmday.time')).toMatchObject({
      value: '5 h',
      sub: 'pmday.fig.time.some 1',
    });
    expect(tile(sample, 'pmday.people').value).toBe('pmday.fig.people.value 2/3');
    expect(tile(sample, 'pmday.free')).toMatchObject({
      value: '17 h 30 min',
      sub: 'pmday.fig.free.some 1',
    });
  });

  it('shows a dash, never a zero, when no PM has a time or no shift is set', () => {
    const bare: PmDayReply = {
      ...sample,
      items: [sample.items[1]!],
      team: { ...sample.team, freeMinutes: null },
    };
    expect(tile(bare, 'pmday.time')).toMatchObject({ value: '–', sub: 'pmday.fig.time.none' });
    expect(tile(bare, 'pmday.free').value).toBe('–');
  });

  it('offers no free time on a day that is over or a Sunday, and flags no finished PM', () => {
    const past: PmDayReply = { ...sample, today: '2026-12-29' };
    expect(tile(past, 'pmday.free')).toMatchObject({ value: '–', sub: 'pmday.fig.free.closed' });
    expect(tile(past, 'pmday.pms').status).toBeUndefined();
    expect(tile({ ...sample, workingDay: false }, 'pmday.free').value).toBe('–');
    const done = sample.items.map((one) => ({ ...one, stage: 'done' as const, people: [] }));
    expect(tile({ ...sample, items: done }, 'pmday.pms').status).toBeUndefined();
  });

  it('draws a timed PM as its share of the day, and one with no time as all the rest', () => {
    const [timed, untimed, free] = sample.people;
    expect(barOf(timed!, sample.items)[0]!.width).toBeCloseTo(100 / 3);
    expect(barOf(untimed!, sample.items)).toMatchObject([{ minutes: null, width: 100 }]);
    expect(barOf(free!, sample.items)).toEqual([]);
  });

  it('fills the bar and no more when a person is over their day', () => {
    const over = { ...sample.people[0]!, minutes: 105, freeMinutes: 0, overMinutes: 105 };
    expect(barOf(over, sample.items)[0]!.width).toBe(100);
    expect(freeText(over, t)).toBe('pmday.over 1 h 45 min');
  });

  it('says beside each person what is free, or why it is not known', () => {
    expect(sample.people.map((one) => freeText(one, t))).toEqual([
      'pmday.free 7 h',
      'pmday.free.unknown',
      'pmday.free.all 10 h 30 min',
      'pmday.away',
    ]);
  });

  const at = { day: '2026-12-28', today: '2026-12-15' };
  const items = [
    pmDate({ id: 'far', machineCode: 'A-1', plannedOn: '2026-12-18' }),
    pmDate({ id: 'near', machineCode: 'B-1', plannedOn: '2026-12-29' }),
    pmDate({ id: 'here', plannedOn: '2026-12-28', state: 'confirmed', stage: 'confirmed' }),
    pmDate({ id: 'asked', plannedOn: '2026-12-28' }),
    pmDate({ id: 'locked', plannedOn: '2026-12-30', state: 'locked', stage: 'locked' }),
    pmDate({ id: 'done', plannedOn: '2026-12-27', state: 'done', stage: 'done' }),
  ];

  it('offers to bring PMs from other days, the nearest first, in the words of who asks', () => {
    const offered = (role: ActorContext['role']) =>
      movable(items, actor(role), at).map((one) => [one.item.id, one.command]);
    expect(offered('head')).toEqual([
      ['near', 'move'],
      ['far', 'move'],
    ]);
    expect(offered('plant_head')).toEqual([
      ['near', 'propose-date'],
      ['far', 'propose-date'],
    ]);
    expect(offered('technician')).toEqual([]);
  });

  it('puts people only on the day’s PMs that production has agreed, and only by who plans', () => {
    expect(staffable(items, actor('head'), at).map((one) => one.id)).toEqual(['here']);
    expect(staffable(items, actor('technician'), at)).toEqual([]);
  });

  it('leads back to a page the login may open', () => {
    expect(wayBack('head').to).toBe('/analytics/pm');
    expect(wayBack('supervisor').to).toBe('/analytics/pm');
    expect(wayBack('technician').to).toBe('/desk/pm');
  });
});
