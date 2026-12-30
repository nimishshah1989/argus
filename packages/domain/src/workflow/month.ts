import { plantDay } from '../analytics/plant-day.js';
import { buildMonth, isBreakdown, peopleOf, raisedOf, type Built } from './built.js';
import { dayBounds } from './day.js';
import type {
  FlowDayView,
  FlowMetrics,
  FlowMonth,
  FlowPersonMonth,
  FlowRaised,
} from './month-types.js';
import {
  anatomyOf,
  byHourOf,
  fixesOf,
  nowOf,
  pausesOf,
  raisedGroups,
  slowStartsOf,
  stat,
} from './panels.js';
import type { FlowInput, FlowTicket } from './types.js';

/**
 * The Work Flow page for one month (ADR 0110).
 *
 * Breakdown figures count live breakdowns only (a stopped machine, raised in the app, not cancelled): a row from the
 * old log has no clock times. Hours logged count every kind of work. Every figure that leans on a recorded time says
 * how many rows had one (`FlowCoverage`). People are listed by name; nothing here ranks them.
 */

const MINUTE_MS = 60_000;
const MONTH = /^(2\d{3})-(0[1-9]|1[0-2])$/;

/** Every plant date of `YYYY-MM`. */
export function monthDates(month: string): string[] {
  const match = MONTH.exec(month);
  if (!match) throw new RangeError(`not a month: ${month}`);
  const count = new Date(Date.UTC(Number(match[1]), Number(match[2]), 0)).getUTCDate();
  return Array.from({ length: count }, (_, i) => `${month}-${String(i + 1).padStart(2, '0')}`);
}

function metricsOf(
  breakdowns: readonly FlowTicket[],
  people: readonly FlowPersonMonth[],
  pauses: ReturnType<typeof pausesOf>,
  ground: Built,
): FlowMetrics {
  const counted = breakdowns.filter((t) => t.status !== 'cancelled');
  const closed = counted.filter((t) => t.status === 'closed');
  const timed = (
    rows: readonly FlowTicket[],
    pick: (t: FlowTicket) => number | null,
    least: number,
  ) => rows.map(pick).filter((v): v is number => v !== null && v >= least);
  return {
    raised: counted.length,
    closed: closed.length,
    cancelled: breakdowns.length - counted.length,
    response: stat(
      timed(counted, (t) => t.responseMin, 0),
      counted.length,
    ),
    handsOn: stat(
      timed(closed, (t) => t.activeMin, 1),
      closed.length,
    ),
    pausedJobs: pauses.pausedJobs,
    pauses: pauses.pauses,
    handedOver: pauses.handedOver,
    sharedJobs: counted.filter((t) => ground.crew.has(t.id)).length,
    loggedMin: people.reduce((sum, p) => sum + p.workedMin, 0),
    peopleLogging: people.length,
  };
}

/** One day opened: a full day per person with work logged in it, by name, and the breakdowns raised in it. */
function dayOf(day: string, ground: Built, raised: readonly FlowRaised[]): FlowDayView {
  const { start, end } = dayBounds(day, ground.timeZone);
  return {
    date: day,
    minutes: Math.round((end - start) / MINUTE_MS),
    people: [...ground.days]
      .filter(([, days]) => days.has(day))
      .sort((a, b) => ground.byName(a[0], b[0]))
      .map(([personId, days]) => ({ ...days.get(day)!, name: ground.nameOf(personId) })),
    raised: raised.filter((r) => r.date === day),
  };
}

/**
 * The minutes of a pause that is still going: a ticket's stored wait minutes count a pause only once it is resumed or
 * closed, so a job paused right now added 0 and the page printed "Paused 0 min" beside two paused jobs (30 Dec check).
 * It runs to the instant the page is read, as an open work stretch does.
 */
function runningPauseMin(ticket: FlowTicket, now: number): number {
  if (ticket.status !== 'waiting' || ticket.waitSince === null) return 0;
  return Math.max(0, Math.round((now - Date.parse(ticket.waitSince)) / 60_000));
}

export function workFlowMonth(input: FlowInput, month: string, day?: string | null): FlowMonth {
  const dates = monthDates(month);
  const ground = buildMonth(input, month, dates);
  const monthOf = (ticket: FlowTicket): string =>
    plantDay(ticket.reportedAt, input.timeZone).slice(0, 7);
  const live = input.tickets.filter(isBreakdown);
  const breakdowns = live.filter((t) => monthOf(t) === month);
  const counted = breakdowns.filter((t) => t.status !== 'cancelled');
  const raised = raisedOf(counted, ground);
  const people = peopleOf(ground, raised);
  const pauses = pausesOf(counted, input.events, input.waitReasons);
  return {
    month,
    dates,
    months: [...new Set([month, ...live.map(monthOf)])].sort(),
    metrics: metricsOf(breakdowns, people, pauses, ground),
    anatomy: anatomyOf(counted.filter((t) => t.status === 'closed')),
    people,
    raised,
    raisedGroups: raisedGroups(raised),
    byHour: byHourOf(raised, ground),
    fixes: fixesOf(counted, input, ground),
    slowStarts: slowStartsOf(counted, ground),
    pauses: {
      waitMin: counted.reduce(
        (sum, t) => sum + (t.waitMin ?? 0) + runningPauseMin(t, ground.now),
        0,
      ),
      vendorMin: counted.reduce((sum, t) => sum + (t.vendorMin ?? 0), 0),
      reasons: pauses.reasons,
    },
    now: nowOf(input),
    day: day && day.startsWith(month) ? dayOf(day, ground, raised) : null,
  };
}
