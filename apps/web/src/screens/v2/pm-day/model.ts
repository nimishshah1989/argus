import type { ActorContext } from '@uptimo/domain';
import { doneElsewhere, takesTime } from '@uptimo/domain/pm-day';
import { addDays } from '@uptimo/shared';
import type { PmDayItem, PmDayPersonReply, PmDayReply } from '@uptimo/shared/pm-day';
import type { FigureData } from '../../../ui/v2/figure-tile.js';
import { readsAnalytics } from '../../../roles.js';
import { daysBetween, movesFor, type PmDate } from '../pm-dates/model.js';

/** The PM day page as pure rules (ADR 0317, Bhaven's PM32): what the page draws and the tests read is one answer. */

export type T = (key: string, values?: Record<string, string | number>) => string;

export const NOTHING = '–';
export const PM_DAY_PATH = '/analytics/pm-day';
export const pmDayHref = (day: string): string => `${PM_DAY_PATH}/${day}`;
export const PLANNED_WORK = '/analytics/pm';

/** Where "back" leads: the PM calendar, or the Desk's PM jobs for a login the calendar is closed to (a technician). */
export const wayBack = (role: string | undefined): { to: string; label: string } =>
  role === undefined || readsAnalytics(role)
    ? { to: PLANNED_WORK, label: 'pmday.calendar' }
    : { to: '/desk/pm', label: 'pmday.desk' };

export const SECTION = { list: 'pm-day-list', people: 'pm-day-people' } as const;

/** A real plant day ("2026-12-28"); an address with anything else opens today. */
export const isDay = (text: string | undefined): text is string =>
  /^\d{4}-\d{2}-\d{2}$/.test(text ?? '') &&
  !Number.isNaN(Date.parse(`${text}T00:00:00Z`)) &&
  addDays(text ?? '', 0) === text;

/** Working time in hours, never in days: "52 h 30 min", since a working day is not 24 hours. */
export function hoursText(minutes: number): string {
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  if (hours === 0) return `${rest} min`;
  return rest === 0 ? `${hours} h` : `${hours} h ${rest} min`;
}

/** Whether anything can still be planned on the day: not when it is over, and not on a Sunday. */
export const isOpen = (reply: PmDayReply): boolean => reply.workingDay && reply.day >= reply.today;

/** The PMs that still take, or took, somebody's time that day: a missed one, or one done on another day, is listed only. */
const counted = (reply: PmDayReply): PmDayItem[] =>
  reply.items.filter((item) => takesTime(item, reply.day));

/** What the day's PMs still need: people, nothing, or, once none is left to do, how they went. */
function pmsNeed(reply: PmDayReply, t: T): Pick<FigureData, 'sub' | 'status'> {
  const waiting = counted(reply).filter((item) => item.stage !== 'done');
  const empty = waiting.filter((item) => item.people.length === 0).length;
  if (!isOpen(reply) || waiting.length === 0) return { sub: t('pmday.fig.pms.closed') };
  return empty > 0
    ? { sub: t('pmday.fig.pms.sub', { n: empty }), status: 'watch' }
    : { sub: t('pmday.fig.pms.staffed') };
}

function pmsTile(reply: PmDayReply, t: T): Pick<FigureData, 'value' | 'sub' | 'status'> {
  const away = reply.items.filter((item) => doneElsewhere(item, reply.day)).length;
  const here = reply.items.length - away;
  const moved = t('pmday.fig.pms.elsewhere', { n: away });
  if (here === 0) return { value: '0', sub: away > 0 ? moved : t('pmday.fig.pms.none') };
  const need = pmsNeed(reply, t);
  return { ...need, value: String(here), sub: away > 0 ? `${need.sub}. ${moved}` : need.sub };
}

/** The standard times together. A PM without one is named, never added as zero. */
function timeTile(reply: PmDayReply, t: T): Pick<FigureData, 'value' | 'sub'> {
  const items = counted(reply);
  const timed = items.flatMap((i) => (i.standardMinutes === null ? [] : [i.standardMinutes]));
  const untimed = items.length - timed.length;
  if (items.length === 0) return { value: NOTHING, sub: t('pmday.fig.time.nothing') };
  if (timed.length === 0) return { value: NOTHING, sub: t('pmday.fig.time.none') };
  return {
    value: hoursText(timed.reduce((sum, one) => sum + one, 0)),
    sub:
      untimed > 0
        ? t('pmday.fig.time.some', { n: untimed })
        : t('pmday.fig.time.sub', { n: timed.length }),
  };
}

function freeTile(reply: PmDayReply, t: T): Pick<FigureData, 'value' | 'sub'> {
  const { team } = reply;
  if (!isOpen(reply)) return { value: NOTHING, sub: t('pmday.fig.free.closed') };
  if (team.freeMinutes === null) return { value: NOTHING, sub: t('pmday.fig.free.none') };
  return {
    value: hoursText(team.freeMinutes),
    sub:
      team.unknown > 0
        ? t('pmday.fig.free.some', { n: team.unknown })
        : t('pmday.fig.free.sub', { n: team.onShift }),
  };
}

/** The four figures at the top; each leads to the part of the page that holds its rows (ADR 0060). */
export function dayTiles(reply: PmDayReply, t: T): FigureData[] {
  const go = (to: keyof typeof SECTION) => ({
    href: `#${SECTION[to]}`,
    label: t(`pmday.go.${to}`),
  });
  const { onPm, onShift } = reply.team;
  return [
    { id: 'pmday.pms', label: t('pmday.fig.pms'), ...pmsTile(reply, t), link: go('list') },
    { id: 'pmday.time', label: t('pmday.fig.time'), ...timeTile(reply, t), link: go('list') },
    {
      id: 'pmday.people',
      label: t('pmday.fig.people'),
      value: t('pmday.fig.people.value', { n: onPm, all: onShift }),
      sub: t('pmday.fig.people.sub'),
      link: go('people'),
    },
    { id: 'pmday.free', label: t('pmday.fig.free'), ...freeTile(reply, t), link: go('people') },
  ];
}

export interface BarPart {
  key: string;
  machineCode: string;
  minutes: number | null;
  /** Its share of the bar, in percent. */
  width: number;
}

/**
 * One person's bar: each PM at its standard time against the working day. A PM with no time set takes the whole rest
 * of the bar, hatched, because how much of it is free is not known.
 */
export function barOf(person: PmDayPersonReply, items: readonly PmDayItem[]): BarPart[] {
  const mine = person.pms.flatMap((key) => items.find((item) => item.key === key) ?? []);
  const scale = Math.max(person.minutes ?? 0, person.plannedMinutes);
  const share = (minutes: number): number => (scale === 0 ? 0 : (minutes / scale) * 100);
  const rest = Math.max(0, 100 - share(person.plannedMinutes));
  return mine.map((item) => ({
    key: item.key,
    machineCode: item.machineCode,
    minutes: item.standardMinutes,
    width: item.standardMinutes === null ? rest / person.untimed : share(item.standardMinutes),
  }));
}

/** What stands beside a person's bar: over, free, free all day, or why it is not known. */
export function freeText(person: PmDayPersonReply, t: T): string {
  if (!person.onShift) return t('pmday.away');
  if (person.overMinutes > 0) return t('pmday.over', { hours: hoursText(person.overMinutes) });
  if (person.untimed > 0) return t('pmday.free.unknown');
  if (person.freeMinutes === null) return t('pmday.free.noShift');
  const hours = hoursText(person.freeMinutes);
  return person.pms.length === 0 ? t('pmday.free.all', { hours }) : t('pmday.free', { hours });
}

/** The day's PMs this login may put people on now: agreed or locked, with no job yet. */
export const staffable = (
  items: readonly PmDate[],
  actor: ActorContext,
  q: { day: string; today: string },
): PmDate[] =>
  items.filter(
    (item) =>
      item.plannedOn === q.day &&
      item.ticket === null &&
      movesFor(item, actor, q.today).includes('people'),
  );

export type MoveHere = { item: PmDate; command: 'move' | 'propose-date' };

/** The planned PMs of other days this login may move to this one, the nearest day first. */
export function movable(
  items: readonly PmDate[],
  actor: ActorContext,
  q: { day: string; today: string },
): MoveHere[] {
  const away = (item: PmDate): number => Math.abs(daysBetween(q.day, item.plannedOn));
  return items
    .filter((item) => item.plannedOn !== q.day)
    .flatMap((item): MoveHere[] => {
      const moves = movesFor(item, actor, q.today);
      if (moves.includes('move')) return [{ item, command: 'move' }];
      return moves.includes('propose-date') ? [{ item, command: 'propose-date' }] : [];
    })
    .sort(
      (a, b) =>
        away(a.item) - away(b.item) ||
        a.item.machineCode.localeCompare(b.item.machineCode, 'en', { numeric: true }),
    );
}
