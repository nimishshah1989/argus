import { PM_OCCURRENCE_OPEN_STATES, type PmOccurrenceState } from '@uptimo/shared';
import { pctOf, pmOutcomeOf } from './analytics/pm-compliance.js';
import { daysBetween } from './insights/common.js';
import { AFTER_PM_DAYS, afterPmGap, afterPmJudged } from './insights/pm-effect.js';

/**
 * The three PM figures read from the planned dates (ADR 0098): PM on time, the overdue list and breakdowns after PM.
 * The arithmetic is the product's existing one: `pmOutcomeOf` judges a date against its tolerance exactly as it
 * judges a PM job for the PM compliance figure, and the after-PM window is insight 7's. Only the source differs:
 * these read `pm_occurrence`, which knows a date that never became a job. Nothing here reads a clock or a database.
 */

/** How many days after a PM a breakdown on its machine counts as following it: insight 7's window. */
export { AFTER_PM_DAYS };

const OPEN: readonly PmOccurrenceState[] = PM_OCCURRENCE_OPEN_STATES;

/** One planned date as the figures read it. */
export interface PmFigureDate {
  id: string;
  machineId: string;
  plannedOn: string;
  state: PmOccurrenceState;
  doneOn: string | null;
  /** Its job is raised and not yet closed. */
  hasJob: boolean;
  toleranceDays: number;
}

/**
 * Where one date stands against its tolerance. `open` is still inside it; `pastTolerance` is open after it (its job
 * is running late, or the daily run has not marked it missed yet) and can no longer be on time.
 */
export type PmDateOutcome =
  'onTime' | 'early' | 'late' | 'missed' | 'pastTolerance' | 'open' | 'cancelled';

export function pmDateOutcome(date: PmFigureDate, today: string): PmDateOutcome {
  if (date.state === 'cancelled' || date.state === 'missed') return date.state;
  const outcome = pmOutcomeOf({
    status: date.state === 'done' ? 'closed' : 'open',
    scheduledOn: date.plannedOn,
    closeDay: date.doneOn,
    toleranceDays: date.toleranceDays,
    asOf: today,
  });
  if (outcome === 'pending') return 'open';
  return outcome === 'overdue' || outcome === 'cancelled' ? 'pastTolerance' : outcome;
}

export interface PmOnTime {
  onTime: number;
  early: number;
  late: number;
  missed: number;
  pastTolerance: number;
  open: number;
  cancelled: number;
  /** On time out of the dates that are decided; null when none is, never 0 or 100. */
  pct: number | null;
}

/**
 * PM on time: the dates done inside their tolerance, out of the dates that are decided (done, missed, or open past
 * the tolerance). A date still inside its tolerance and a cancelled date are counted but not judged.
 */
export function pmOnTime(dates: readonly PmFigureDate[], today: string): PmOnTime {
  const counts: PmOnTime = {
    onTime: 0,
    early: 0,
    late: 0,
    missed: 0,
    pastTolerance: 0,
    open: 0,
    cancelled: 0,
    pct: null,
  };
  for (const date of dates) counts[pmDateOutcome(date, today)] += 1;
  const judged = counts.onTime + counts.early + counts.late + counts.missed + counts.pastTolerance;
  counts.pct = pctOf(counts.onTime, judged);
  return counts;
}

export interface PmOverdueFacts {
  daysOverdue: number;
  /** Open after its tolerance: about to be missed, or late whatever happens. */
  pastTolerance: boolean;
  /** Its job is already raised. */
  inProgress: boolean;
}

/** The open dates whose planned day has passed, oldest first, each with how late it is. */
export function pmOverdueList<T extends PmFigureDate>(
  dates: readonly T[],
  today: string,
): (T & PmOverdueFacts)[] {
  return dates
    .filter((date) => OPEN.includes(date.state) && date.plannedOn < today)
    .map((date) => ({
      ...date,
      daysOverdue: daysBetween(date.plannedOn, today) ?? 0,
      pastTolerance: pmDateOutcome(date, today) === 'pastTolerance',
      inProgress: date.hasJob,
    }))
    .sort((a, b) => a.plannedOn.localeCompare(b.plannedOn) || a.id.localeCompare(b.id));
}

/** One breakdown: its ticket, its machine and the plant day it was reported. */
export interface PmFigureBreakdown {
  ticketId: string;
  ref: string;
  machineId: string;
  reportedOn: string;
}

export interface PmFollowed {
  occurrenceId: string;
  machineId: string;
  doneOn: string;
  /** False while the window after this PM is still running. */
  windowOver: boolean;
  breakdowns: { ticketId: string; ref: string; reportedOn: string; days: number }[];
}

export interface PmBreakdownsAfter {
  windowDays: number;
  /** The done PMs, and those of them whose window is over: only those are judged. */
  done: number;
  judged: number;
  /** The judged PMs followed by at least one breakdown, and their share of the judged ones. */
  followed: number;
  sharePct: number | null;
  /** Every breakdown that followed a done PM, a ticket counted once. */
  breakdowns: number;
  machines: { machineId: string; donePms: number; followedPms: number; breakdowns: number }[];
  /** The done PMs that were followed, oldest first. */
  rows: PmFollowed[];
}

/** The breakdowns that followed one done PM on its machine, nearest first. */
function followersOf(
  date: PmFigureDate,
  doneOn: string,
  breakdowns: readonly PmFigureBreakdown[],
): PmFollowed['breakdowns'] {
  return breakdowns
    .filter((b) => b.machineId === date.machineId)
    .flatMap((b) => {
      const days = afterPmGap(doneOn, b.reportedOn);
      return days === null
        ? []
        : [{ ticketId: b.ticketId, ref: b.ref, reportedOn: b.reportedOn, days }];
    })
    .sort((a, b) => a.days - b.days || a.ref.localeCompare(b.ref));
}

/**
 * Breakdowns after PM: for each done date, the breakdowns reported on the same machine from the day after it was
 * done to `AFTER_PM_DAYS` days after. The share is taken over the PMs whose window is over, as insight 7 does: a PM
 * done yesterday has not had the time to be followed.
 */
export function pmBreakdownsAfter(
  dates: readonly PmFigureDate[],
  breakdowns: readonly PmFigureBreakdown[],
  today: string,
): PmBreakdownsAfter {
  const done = dates.filter((date) => date.state === 'done' && date.doneOn !== null);
  const rows: PmFollowed[] = [];
  const machines = new Map<
    string,
    { donePms: number; followedPms: number; tickets: Set<string> }
  >();
  let judged = 0;
  let followed = 0;
  for (const date of done) {
    const doneOn = date.doneOn as string;
    const windowOver = afterPmJudged(doneOn, today);
    const after = followersOf(date, doneOn, breakdowns);
    const machine = machines.get(date.machineId) ?? {
      donePms: 0,
      followedPms: 0,
      tickets: new Set<string>(),
    };
    machines.set(date.machineId, machine);
    machine.donePms += 1;
    if (windowOver) judged += 1;
    if (after.length === 0) continue;
    if (windowOver) followed += 1;
    machine.followedPms += 1;
    for (const b of after) machine.tickets.add(b.ticketId);
    rows.push({
      occurrenceId: date.id,
      machineId: date.machineId,
      doneOn,
      windowOver,
      breakdowns: after,
    });
  }
  const perMachine = [...machines]
    .map(([machineId, m]) => ({
      machineId,
      donePms: m.donePms,
      followedPms: m.followedPms,
      breakdowns: m.tickets.size,
    }))
    .filter((m) => m.breakdowns > 0)
    .sort((a, b) => b.breakdowns - a.breakdowns || a.machineId.localeCompare(b.machineId));
  return {
    windowDays: AFTER_PM_DAYS,
    done: done.length,
    judged,
    followed,
    sharePct: pctOf(followed, judged),
    breakdowns: perMachine.reduce((sum, m) => sum + m.breakdowns, 0),
    machines: perMachine,
    rows: rows.sort(
      (a, b) => a.doneOn.localeCompare(b.doneOn) || a.occurrenceId.localeCompare(b.occurrenceId),
    ),
  };
}
