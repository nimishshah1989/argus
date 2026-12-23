import {
  addDays,
  PM_OCCURRENCE_OPEN_STATES,
  type PmOccurrenceStage,
  type PmOccurrenceState,
} from '@uptimo/shared';
import { has } from './permissions/capabilities.js';
import type { ActorContext } from './types.js';

/**
 * The lifecycle of one planned PM date (ADR 0095), as a pure rule: which move is allowed from which state, and what
 * the row holds afterwards. The server locks the row, asks this rule and stores the answer; nothing here reads a
 * clock or a database. Every answer satisfies the table's CHECKs: `confirmed` and `locked` carry a confirmation
 * time, `locked` a lock time, and `done` is the only state with a done day.
 */

/** The part of a `pm_occurrence` row the rule reads and writes. */
export interface PmOccurrenceFacts {
  state: PmOccurrenceState;
  plannedOn: string;
  notifiedAt: Date | null;
  confirmedAt: Date | null;
  confirmedByPersonId: string | null;
  lockedAt: Date | null;
  doneOn: string | null;
  /** The PM job raised for this date; set from `start` until the job is cancelled. */
  ticketId: string | null;
}

/**
 * Every move. `notify`, `miss`, `done` and `release` are the system's (the daily job and the ticket's own close or
 * cancel); the rest are a person's. `start` is both: the job on the day, or a maintenance person by hand.
 */
export const PM_ACTIONS = [
  'notify',
  'confirm',
  'propose_date',
  'move',
  'lock',
  'unlock',
  'start',
  'done',
  'release',
  'miss',
  'cancel',
] as const;
export type PmAction = (typeof PM_ACTIONS)[number];

export interface PmMoveInput {
  /** The plant's day and the instant of the move. */
  today: string;
  now: Date;
  /** The plant's `pm_notice_days`. */
  noticeDays: number;
  /** `pmToleranceDays(plan.intervalDays)`. */
  toleranceDays: number;
  /** Who confirms or names another date; null on a shared phone with nobody acting. */
  actorPersonId?: string | null;
  /** `propose_date` and `move`: the new plant day. */
  newDate?: string;
  /** `start`: the job just raised. */
  ticketId?: string;
  /** `start`: true for the daily job, which raises only a locked date on or after its day. */
  byJob?: boolean;
  /** `move`: a PM type production is not asked about (ADR 0278) stays agreed on its new day. */
  direct?: boolean;
  /** `done`: the plant day the job closed on. */
  doneOn?: string;
}

export type PmRefusalCode =
  'wrong_state' | 'too_early' | 'bad_date' | 'has_ticket' | 'no_ticket' | 'not_due';

export type PmMoveResult =
  { ok: true; next: PmOccurrenceFacts } | { ok: false; code: PmRefusalCode; message: string };

const refused = (code: PmRefusalCode, message: string): PmMoveResult => ({
  ok: false,
  code,
  message,
});
const moved = (next: PmOccurrenceFacts): PmMoveResult => ({ ok: true, next });

const isOpen = (state: PmOccurrenceState): boolean =>
  (PM_OCCURRENCE_OPEN_STATES as readonly string[]).includes(state);
const inState = (occ: PmOccurrenceFacts, states: readonly PmOccurrenceState[]): boolean =>
  states.includes(occ.state);

/** Monday to Saturday: the days production can name for a PM. */
export function pmWorkingDay(day: string): boolean {
  return new Date(`${day}T00:00:00Z`).getUTCDay() !== 0;
}

/** True once the day production must be asked has come: `noticeDays` before the planned day, or later. */
export function pmNoticeDue(occ: PmOccurrenceFacts, today: string, noticeDays: number): boolean {
  return occ.state === 'proposed' && today >= addDays(occ.plannedOn, -noticeDays);
}

/** True when an open date with no job has run past its tolerance. */
export function pmOverdue(occ: PmOccurrenceFacts, today: string, toleranceDays: number): boolean {
  return isOpen(occ.state) && !occ.ticketId && addDays(occ.plannedOn, toleranceDays) < today;
}

const WRONG_STATE: Record<PmAction, string> = {
  notify: 'Only a proposed date is sent to production',
  confirm: 'Only a proposed or notified date can be confirmed',
  propose_date: 'Another date can be named only before the PM is locked',
  move: 'This PM can no longer move: its work has started or its day is over',
  lock: 'Only a date production has confirmed can be locked',
  unlock: 'Only a locked PM can be unlocked',
  start: 'Only a confirmed or locked PM can be started',
  done: 'Only a PM whose job is open can be done',
  release: 'Only a PM whose job is open can lose its job',
  miss: 'Only an open date can be missed',
  cancel: 'Only an open date can be cancelled',
};

const FROM: Record<PmAction, readonly PmOccurrenceState[]> = {
  notify: ['proposed'],
  confirm: ['proposed', 'notified'],
  propose_date: ['proposed', 'notified', 'confirmed'],
  // ADR 0096: a locked date moves too while it has no job; the move unlocks it.
  move: ['proposed', 'notified', 'confirmed', 'locked'],
  lock: ['confirmed'],
  unlock: ['locked'],
  start: ['confirmed', 'locked'],
  done: ['locked'],
  release: ['locked'],
  miss: PM_OCCURRENCE_OPEN_STATES,
  cancel: PM_OCCURRENCE_OPEN_STATES,
};

/**
 * The new day of `propose_date` or `move`, or why it will not do. Production names a working day after today; it
 * may be earlier than the day it replaces, because the machine can be free sooner (ADR 0095 point 2).
 */
function newDateProblem(
  occ: PmOccurrenceFacts,
  action: PmAction,
  input: PmMoveInput,
): string | null {
  const day = input.newDate;
  if (!day) return 'A new date is needed';
  if (day === occ.plannedOn) return 'That is the date the PM already has';
  if (action === 'propose_date') {
    if (day <= input.today) return 'The new date must be after today';
    if (!pmWorkingDay(day)) return 'The new date must be a working day, Monday to Saturday';
  } else if (day < input.today) return 'The new date cannot be in the past';
  return null;
}

function startMove(occ: PmOccurrenceFacts, input: PmMoveInput): PmMoveResult {
  if (occ.ticketId) return refused('has_ticket', 'This PM already has its job');
  if (!input.ticketId) return refused('no_ticket', 'A start needs the job it raised');
  if (input.byJob) {
    if (occ.state !== 'locked')
      return refused('wrong_state', 'The daily run starts only a locked PM');
    if (input.today < occ.plannedOn) return refused('too_early', 'The planned day has not come');
  } else if (input.today < addDays(occ.plannedOn, -input.toleranceDays))
    return refused('too_early', 'This PM cannot be started this long before its planned day');
  return moved({
    ...occ,
    state: 'locked',
    confirmedAt: occ.confirmedAt ?? input.now,
    lockedAt: occ.lockedAt ?? input.now,
    ticketId: input.ticketId,
  });
}

function dateMove(occ: PmOccurrenceFacts, action: PmAction, input: PmMoveInput): PmMoveResult {
  if (occ.ticketId)
    return refused('has_ticket', 'This PM has its job open; close or cancel the job first');
  const problem = newDateProblem(occ, action, input);
  if (problem) return refused('bad_date', problem);
  const plannedOn = input.newDate as string;
  if (action === 'move' && input.direct) return moved({ ...occ, plannedOn });
  // Production has agreed to the date it names; a date maintenance picks is asked again from the start.
  return action === 'propose_date'
    ? moved({
        ...occ,
        state: 'confirmed',
        plannedOn,
        confirmedAt: input.now,
        confirmedByPersonId: input.actorPersonId ?? null,
      })
    : moved({
        ...occ,
        state: 'proposed',
        plannedOn,
        lockedAt: null,
        notifiedAt: null,
        confirmedAt: null,
        confirmedByPersonId: null,
      });
}

/** The moves that turn on whether the date has its job, or on the calendar alone. */
function ticketMove(occ: PmOccurrenceFacts, action: PmAction, input: PmMoveInput): PmMoveResult {
  const noJob = refused('no_ticket', 'This PM has no job yet');
  const hasJob = refused('has_ticket', 'This PM has its job open; close or cancel the job first');
  switch (action) {
    case 'unlock':
      return occ.ticketId ? hasJob : moved({ ...occ, state: 'confirmed', lockedAt: null });
    case 'done':
      if (!occ.ticketId) return noJob;
      if (!input.doneOn) return refused('bad_date', 'A done PM needs the day it was done');
      return moved({ ...occ, state: 'done', doneOn: input.doneOn });
    case 'release':
      return occ.ticketId ? moved({ ...occ, ticketId: null }) : noJob;
    case 'miss':
      if (occ.ticketId) return hasJob;
      return pmOverdue(occ, input.today, input.toleranceDays)
        ? moved({ ...occ, state: 'missed' })
        : refused('not_due', 'This PM is still inside its tolerance');
    default:
      return occ.ticketId ? hasJob : moved({ ...occ, state: 'cancelled' });
  }
}

/**
 * One move on one planned PM date: the row afterwards, or why the move is refused. It never changes `occ`.
 */
export function pmMove(occ: PmOccurrenceFacts, action: PmAction, input: PmMoveInput): PmMoveResult {
  if (!inState(occ, FROM[action])) return refused('wrong_state', WRONG_STATE[action]);
  switch (action) {
    case 'notify':
      return pmNoticeDue(occ, input.today, input.noticeDays)
        ? moved({ ...occ, state: 'notified', notifiedAt: input.now })
        : refused('too_early', 'The notice day has not come');
    case 'confirm':
      return moved({
        ...occ,
        state: 'confirmed',
        confirmedAt: input.now,
        confirmedByPersonId: input.actorPersonId ?? null,
      });
    case 'propose_date':
    case 'move':
      return dateMove(occ, action, input);
    case 'lock':
      return moved({ ...occ, state: 'locked', lockedAt: input.now });
    case 'start':
      return startMove(occ, input);
    default:
      return ticketMove(occ, action, input);
  }
}

/**
 * What a screen shows: the stored state, with `locked` split by what has happened since. `assigned` is locked with
 * people on it and no job; `in_progress` is locked with its job raised and not yet closed. `ticketStatus` is the
 * job's own status when the caller has read it: a job that has closed or been cancelled while the date still holds
 * it (the daily run settles such a date) shows as what it is, done or without a job, not as in progress.
 */
export function pmStage(
  occ: Pick<PmOccurrenceFacts, 'state' | 'ticketId'>,
  assignedCount: number,
  ticketStatus?: string | null,
): PmOccurrenceStage {
  if (occ.state !== 'locked') return occ.state;
  if (occ.ticketId && ticketStatus === 'closed') return 'done';
  if (occ.ticketId && ticketStatus !== 'cancelled') return 'in_progress';
  return assignedCount > 0 ? 'assigned' : 'locked';
}

// Who may make each move (ADR 0095). They live beside the rule so the access map can replace them in one place.

/** Who sees the planned PM dates: everyone who plans, agrees to or does a PM. */
export function canReadPmOccurrences(ctx: ActorContext): boolean {
  return has(ctx, 'pm.view');
}

/**
 * Production's answer to a planned PM (confirm it, or name another date): the supervisor, the plant head and the
 * admin. A supervisor whose login has a cell answers only for machines of that cell; `machineCell` is the machine's.
 */
export function canAnswerPm(ctx: ActorContext, machineCell: string | null): boolean {
  if (!has(ctx, 'pm.answer')) return false;
  if (ctx.role !== 'supervisor' || !ctx.cell) return true;
  return ctx.cell === machineCell;
}

/**
 * The next-best days for a date production refuses (ADR 0098): everyone who reads the dates, but a supervisor
 * whose login has a cell only for machines of that cell, as for the answer itself.
 */
export function canSuggestPmDate(ctx: ActorContext, machineCell: string | null): boolean {
  if (!canReadPmOccurrences(ctx)) return false;
  return ctx.role !== 'supervisor' || canAnswerPm(ctx, machineCell);
}

/** The PM figures (on time, overdue, breakdowns after PM; ADR 0098): those who plan or agree to PMs, plant-wide. */
export function canReadPmFigures(ctx: ActorContext): boolean {
  return has(ctx, 'pm.answer') || has(ctx, 'pm.plan');
}

/** Maintenance's planning moves (add, move, lock, unlock, cancel, assign people): the head and the admin. */
export function canPlanPm(ctx: ActorContext): boolean {
  return has(ctx, 'pm.plan');
}

/** The company's own list of PM types (ADR 0278, Bhaven's PM31 "Admin only"): the admin, who plans PMs for all. */
export function canSetPmTypes(ctx: ActorContext): boolean {
  return has(ctx, 'pm.plan') && has(ctx, 'people.manage');
}

/** Starting the job of a planned PM by hand: the technician, the head and the admin. */
export function canStartPm(ctx: ActorContext): boolean {
  return has(ctx, 'pm.start');
}
