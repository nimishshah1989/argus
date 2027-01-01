import type { TFunction } from 'i18next';
import type { Sheet } from '@uptimo/shared/xlsx';
import type { MonthOn, PlantTaskItem, Repeat, RepeatEnd } from '@uptimo/shared';
import type { Config } from '../../../api.js';
import { addDays, isoWeekday, occurrences } from '@uptimo/domain/plant-tasks';

/** The plant task screens' pure parts (ADR 0450): the repeat in words, the quick choices, ranges, rows, the sheet. */

export type Nth = 1 | 2 | 3 | 4 | -1;

/** Which of the day's month weeks it falls in: the 2nd Tuesday, or the last one when no 5th exists. */
export function nthOf(day: string): Nth {
  const dd = Number(day.slice(8, 10));
  const week = Math.ceil(dd / 7);
  const sameMonth = addDays(day, 7).slice(0, 7) === day.slice(0, 7);
  if (!sameMonth) return -1;
  return Math.min(4, week) as Nth;
}

const NEVER: RepeatEnd = { never: true };

/** The calendar's quick choices for a start day (Google Calendar's Repeat list), then Custom. */
export type QuickKey =
  'none' | 'daily' | 'weekly' | 'weekdays' | 'monthlyDay' | 'monthlyNth' | 'custom';

export function quickRepeat(key: Exclude<QuickKey, 'custom'>, startsOn: string): Repeat {
  const wd = isoWeekday(startsOn);
  switch (key) {
    case 'none':
      return { every: 'none' };
    case 'daily':
      return { every: 'day', interval: 1, ends: NEVER };
    case 'weekly':
      return { every: 'week', interval: 1, days: [wd], ends: NEVER };
    case 'weekdays':
      return { every: 'week', interval: 1, days: [1, 2, 3, 4, 5, 6], ends: NEVER };
    case 'monthlyDay':
      return {
        every: 'month',
        interval: 1,
        on: { day: Number(startsOn.slice(8, 10)) },
        ends: NEVER,
      };
    case 'monthlyNth':
      return {
        every: 'month',
        interval: 1,
        on: { nth: nthOf(startsOn), weekday: wd },
        ends: NEVER,
      };
  }
}

const QUICK_KEYS = ['none', 'daily', 'weekly', 'weekdays', 'monthlyDay', 'monthlyNth'] as const;

/** Which quick choice a repeat is, or `custom` when none matches exactly. */
export function quickOf(repeat: Repeat, startsOn: string): QuickKey {
  const same = (a: Repeat, b: Repeat) => JSON.stringify(a) === JSON.stringify(b);
  return QUICK_KEYS.find((key) => same(quickRepeat(key, startsOn), repeat)) ?? 'custom';
}

/** The quick choices' words for this start day ("Every week on Friday"). */
export function quickLabel(key: QuickKey, startsOn: string, t: TFunction): string {
  const wd = isoWeekday(startsOn);
  const day = t(`weekday.${wd}`);
  switch (key) {
    case 'weekly':
      return t('repeat.weekly', { day });
    case 'monthlyDay':
      return t('repeat.monthlyDay', { n: Number(startsOn.slice(8, 10)) });
    case 'monthlyNth':
      return t('repeat.monthlyNth', { nth: t(`repeat.nth.${nthOf(startsOn)}`), day });
    case 'none':
      return t('repeat.none');
    case 'daily':
      return t('repeat.daily');
    case 'weekdays':
      return t('repeat.weekdays');
    case 'custom':
      return t('repeat.custom');
  }
}

/** "Mon, Wed and Fri" in the short weekday names. */
function dayList(days: readonly number[], t: TFunction): string {
  const names = [...days].sort((a, b) => a - b).map((d) => t(`weekday.short.${d}`));
  return names.join(', ');
}

function monthWords(on: MonthOn, every: number, t: TFunction): string {
  if ('day' in on)
    return every === 1
      ? t('repeat.say.monthDay', { n: on.day })
      : t('repeat.say.monthDayN', { every, n: on.day });
  const words = { nth: t(`repeat.nth.${on.nth}`), day: t(`weekday.${on.weekday}`) };
  return every === 1
    ? t('repeat.say.monthNth', words)
    : t('repeat.say.monthNthN', { every, ...words });
}

/** A repeat as one plain sentence: "Every week on Mon, Wed, Fri, until 31 Mar". */
export function sayRepeat(
  repeat: Repeat,
  startsOn: string,
  t: TFunction,
  showDay: (day: string) => string,
): string {
  if (repeat.every === 'none') return t('repeat.say.none', { day: showDay(startsOn) });
  let head: string;
  if (repeat.every === 'day')
    head =
      repeat.interval === 1 ? t('repeat.say.day') : t('repeat.say.dayN', { n: repeat.interval });
  else if (repeat.every === 'week') {
    const days = dayList(repeat.days, t);
    head =
      repeat.interval === 1
        ? t('repeat.say.week', { days })
        : t('repeat.say.weekN', { n: repeat.interval, days });
  } else head = monthWords(repeat.on, repeat.interval, t);
  if ('until' in repeat.ends)
    return `${head}, ${t('repeat.say.until', { day: showDay(repeat.ends.until) })}`;
  if ('count' in repeat.ends) return `${head}, ${t('repeat.say.count', { n: repeat.ends.count })}`;
  return head;
}

/** The next few days of a repeat from its start (the preview under the Repeat box). */
export function nextDays(repeat: Repeat, startsOn: string, count = 5): string[] {
  return occurrences(repeat, startsOn, { from: startsOn, to: addDays(startsOn, 400) }).slice(
    0,
    count,
  );
}

/** The Plant tasks page's ranges around today. */
export type RangeKey = 'week' | 'next' | 'past';
export function rangeFor(key: RangeKey, today: string): { from: string; to: string } {
  if (key === 'past') return { from: addDays(today, -30), to: today };
  if (key === 'next') return { from: today, to: addDays(today, 27) };
  const monday = addDays(today, 1 - isoWeekday(today));
  return { from: monday, to: addDays(monday, 6) };
}

/** A category's words from the plant's own list, or its code when the list no longer has it. */
export function categoryLabel(
  config: Pick<Config, 'lists'> | undefined,
  code: string | null,
): string {
  if (!code) return '';
  const item = (config?.lists.task_category ?? []).find((i) => i.code === code);
  return item?.label ?? code;
}

/** The status words of a task row, late first. */
export function statusWords(item: PlantTaskItem, t: TFunction): string {
  const status = t(`ptask.status.${item.status}`);
  return item.late ? `${t('ptask.late')} · ${status}` : status;
}

/** Whether Done may be pressed now: every point answered, a photo when one is needed (the server checks again). */
export function doneBlocker(item: PlantTaskItem, t: TFunction): string | null {
  if (item.checklist.some((c) => c.ok == null)) return t('ptask.today.checksLeft');
  return null;
}

/** The Plant tasks page's Excel: one row per task day, exact values. */
export function tasksSheet(
  items: readonly PlantTaskItem[],
  config: Pick<Config, 'lists'> | undefined,
  t: TFunction,
): Sheet[] {
  const header = [
    t('ptask.col.day'),
    t('ptask.col.ref'),
    t('ptask.col.task'),
    t('ptask.col.category'),
    t('ptask.col.where'),
    t('ptask.col.assignee'),
    t('ptask.col.status'),
    t('ptask.col.checks'),
    t('ptask.col.doneBy'),
    t('ptask.col.doneAt'),
    t('ptask.col.repeats'),
  ];
  const rows = items.map((i) => [
    i.day,
    i.ref ?? '',
    i.title,
    categoryLabel(config, i.category),
    i.location ?? '',
    i.assigneeName ?? '',
    statusWords(i, t),
    i.checksTotal > 0 ? t('ptask.checks', { done: i.checksDone, total: i.checksTotal }) : '',
    i.closedByName ?? '',
    i.closedAt ?? '',
    i.repeats ? t('repeat.mark') : '',
  ]);
  return [{ name: t('ptask.sheet'), rows: [header, ...rows] }];
}

/** The people a task may go to: every active person who works (not the board's or the admin's seat). */
export function assignable(config: Pick<Config, 'people'> | undefined) {
  return (config?.people ?? [])
    .filter((p) => p.active !== false && p.systemOnly !== true)
    .sort((a, b) => a.name.localeCompare(b.name));
}
