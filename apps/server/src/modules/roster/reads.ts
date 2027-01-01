import type { PortTx } from '@uptimo/shared';
import type { PoolClient } from 'pg';
import {
  freeIn,
  minutesInShift,
  shiftsOfPeople,
  whoIsOn,
  type RosterBoard,
} from '@uptimo/domain/roster';
import { loadBoard } from './board.js';
import { placementsOf, stillPlaceable } from './plans.js';
import { lockedPlansBetween } from './repo/plans.js';

type Db = Pick<PoolClient, 'query'>;

/**
 * What other modules may ask the planner (ADR 0100): who stands on a machine, who is free in a shift, and whether a
 * person is planned to work on a day. The answer for a day comes from the locked plan that covers it; a day no locked
 * plan covers is answered from the board as it stands, which is the plant's standing plan.
 */

/** Approved leave as the leave module answers it (ADR 0431); wired in modules/index.ts, none until then. */
export type ApprovedLeavePort = (
  tx: PortTx,
  tenantId: string,
  q: { from: string; to: string; personIds?: readonly string[] },
) => Promise<{ personId: string; from: string; to: string; halfDay: boolean }[]>;

let approvedLeave: ApprovedLeavePort = async () => [];

export function setApprovedLeave(port: ApprovedLeavePort): void {
  approvedLeave = port;
}

/** Day -> person -> 'full' or 'half', for the approved leave touching a period. */
async function leaveByDay(
  tx: Db,
  tenantId: string,
  q: { from: string; to: string; personIds?: readonly string[] },
): Promise<Map<string, Map<string, 'full' | 'half'>>> {
  const out = new Map<string, Map<string, 'full' | 'half'>>();
  for (const l of await approvedLeave(tx as PortTx, tenantId, q))
    for (const day of daysBetween(l.from < q.from ? q.from : l.from, l.to > q.to ? q.to : l.to)) {
      const m = out.get(day) ?? new Map<string, 'full' | 'half'>();
      m.set(l.personId, l.halfDay ? 'half' : 'full');
      out.set(day, m);
    }
  return out;
}

const onFullLeave = (
  leave: Map<string, Map<string, 'full' | 'half'>>,
  day: string,
  personId: string,
) => leave.get(day)?.get(personId) === 'full';

/**
 * "personId|day" for every full day of approved leave in a period: a caller that falls back to a person's usual shift
 * (Floor Mode) must not do so on these days.
 */
export async function fullLeaveDays(
  port: PortTx,
  tenantId: string,
  q: { from: string; to: string; personIds?: readonly string[] },
): Promise<Set<string>> {
  const out = new Set<string>();
  for (const [day, people] of await leaveByDay(port as Db, tenantId, q))
    for (const [personId, kind] of people) if (kind === 'full') out.add(`${personId}|${day}`);
  return out;
}

/** The longest period one question may span. */
export const ROSTER_READ_MAX_DAYS = 92;

const DAY = /^\d{4}-\d{2}-\d{2}$/;

function daysBetween(from: string, to: string): string[] {
  if (!DAY.test(from) || !DAY.test(to) || from > to) return [];
  const out: string[] = [];
  const at = new Date(`${from}T00:00:00Z`);
  while (out.length < ROSTER_READ_MAX_DAYS) {
    const day = at.toISOString().slice(0, 10);
    if (day > to) break;
    out.push(day);
    at.setUTCDate(at.getUTCDate() + 1);
  }
  return out;
}

/** The board of each day of a period: the standing board, or the locked plan's placements on it. */
async function boardsOf(
  tx: Db,
  tenantId: string,
  from: string,
  to: string,
): Promise<{ day: string; board: RosterBoard; locked: boolean }[]> {
  const days = daysBetween(from, to);
  if (days.length === 0) return [];
  const standing = (await loadBoard(tx, tenantId)).board;
  const plans = (await lockedPlansBetween(tx, tenantId, from, days.at(-1)!)).map((p) => ({
    ...p,
    board: { ...standing, placements: stillPlaceable(standing, placementsOf(p.placements)) },
  }));
  return days.map((day) => {
    const plan = plans.find((p) => p.validFrom <= day && p.validTo >= day);
    return { day, board: plan?.board ?? standing, locked: plan !== undefined };
  });
}

export interface OnMachine {
  personId: string;
  positionId: string;
  shiftCode: string;
  /** Planned hours when the shift is stretched; null is the standard shift. */
  hours: number | null;
}

/** The people planned on a machine on a day, in one roster shift or in all of them. */
export async function whoIsOnMachine(
  tx: Db,
  tenantId: string,
  q: { machineId: string; day: string; shiftCode?: string },
): Promise<OnMachine[]> {
  const [at] = await boardsOf(tx, tenantId, q.day, q.day);
  if (!at) return [];
  const leave = await leaveByDay(tx, tenantId, { from: q.day, to: q.day });
  return whoIsOn(at.board, q.machineId, q.shiftCode)
    .filter((p) => !onFullLeave(leave, q.day, p.personId))
    .map((p) => ({
      personId: p.personId,
      positionId: p.positionId,
      shiftCode: p.shiftCode,
      hours: p.hours,
    }));
}

/** The planned people who stand nowhere in a roster shift on a day, optionally of one team. */
export async function whoIsFree(
  tx: Db,
  tenantId: string,
  q: { day: string; shiftCode: string; team?: 'production' | 'maintenance' },
): Promise<string[]> {
  const [at] = await boardsOf(tx, tenantId, q.day, q.day);
  if (!at) return [];
  const free = new Set(freeIn(at.board, q.shiftCode));
  const leave = await leaveByDay(tx, tenantId, { from: q.day, to: q.day });
  return at.board.people
    .filter(
      (p) =>
        free.has(p.id) &&
        !onFullLeave(leave, q.day, p.id) &&
        (q.team === undefined || p.team === q.team),
    )
    .map((p) => p.id);
}

export interface RosterAvailability {
  personId: string;
  day: string;
  available: boolean;
  /** The person's first roster shift of the day. */
  shiftCode: string | null;
  /** How long that shift is planned for the person; null when they stand in none. */
  minutes: number | null;
  /** `leave`: approved leave (ADR 0431); `not_rostered`: the person stands nowhere on that day's plan. */
  reason: 'off' | 'leave' | 'not_rostered' | null;
}

/**
 * Whether each person is planned to work on each day of a period: the shape the PM workflow asks for when it picks
 * people for a planned date. Without `personIds`, every active planned person is answered.
 */
export async function rosterAvailability(
  port: PortTx,
  tenantId: string,
  q: { from: string; to: string; personIds?: readonly string[] },
): Promise<RosterAvailability[]> {
  const tx = port as Db;
  const wanted = q.personIds ? new Set(q.personIds) : null;
  const leave = await leaveByDay(tx, tenantId, q);
  const out: RosterAvailability[] = [];
  const answered = new Set<string>();
  for (const { day, board } of await boardsOf(tx, tenantId, q.from, q.to)) {
    // A day nobody is planned on is a day the planner is not used for: only approved leave says who is away.
    if (board.placements.length === 0) continue;
    const shifts = shiftsOfPeople(board);
    for (const person of board.people) {
      if (!person.active || (wanted && !wanted.has(person.id))) continue;
      answered.add(`${day}|${person.id}`);
      out.push(
        plannedDay(
          board,
          { day, personId: person.id, code: shifts.get(person.id)?.[0] ?? null },
          leave.get(day)?.get(person.id),
        ),
      );
    }
  }
  out.push(...leaveOnlyDays(leave, answered, wanted));
  return out;
}

/** One planned person's day, with approved leave laid over it: a full day makes them away, a half day halves it. */
function plannedDay(
  board: RosterBoard,
  at: { day: string; personId: string; code: string | null },
  away: 'full' | 'half' | undefined,
): RosterAvailability {
  const { day, personId, code } = at;
  const minutes = code === null ? null : minutesInShift(board, personId, code);
  if (away === 'full')
    return { personId, day, available: false, shiftCode: code, minutes: null, reason: 'leave' };
  return {
    personId,
    day,
    available: code !== null,
    shiftCode: code,
    minutes: away === 'half' && minutes !== null ? Math.round(minutes / 2) : minutes,
    reason: code === null ? 'not_rostered' : null,
  };
}

/** Approved leave of people the plan does not answer for (no planner in use, or not on it) still makes them away. */
function leaveOnlyDays(
  leave: Map<string, Map<string, 'full' | 'half'>>,
  answered: ReadonlySet<string>,
  wanted: ReadonlySet<string> | null,
): RosterAvailability[] {
  const out: RosterAvailability[] = [];
  for (const [day, people] of leave)
    for (const [personId, kind] of people) {
      if (kind !== 'full' || answered.has(`${day}|${personId}`)) continue;
      if (wanted && !wanted.has(personId)) continue;
      out.push({
        personId,
        day,
        available: false,
        shiftCode: null,
        minutes: null,
        reason: 'leave',
      });
    }
  return out;
}

export interface PlannedShift {
  personId: string;
  day: string;
  code: string;
  /** `HH:MM`, plant-local; `endsAt` before `startsAt` means the next day. */
  startsAt: string;
  endsAt: string;
}

/**
 * Each person's first planned shift on each day of a period, with its clock times: what Floor Mode (ADR 0340) starts
 * and ends a worker's locked phone by. A day nobody is planned on answers nobody.
 */
export async function plannedShifts(
  port: PortTx,
  tenantId: string,
  q: { from: string; to: string; personIds?: readonly string[] },
): Promise<PlannedShift[]> {
  const tx = port as Db;
  const wanted = q.personIds ? new Set(q.personIds) : null;
  const out: PlannedShift[] = [];
  const leave = await leaveByDay(tx, tenantId, q);
  for (const { day, board } of await boardsOf(tx, tenantId, q.from, q.to)) {
    if (board.placements.length === 0) continue;
    const byCode = new Map(board.shifts.map((s) => [s.code, s]));
    for (const [personId, codes] of shiftsOfPeople(board)) {
      if (wanted && !wanted.has(personId)) continue;
      // A person on a full day of approved leave has no shift to start their phone's lock by.
      if (onFullLeave(leave, day, personId)) continue;
      const shift = codes[0] ? byCode.get(codes[0]) : undefined;
      if (shift)
        out.push({
          personId,
          day,
          code: shift.code,
          startsAt: shift.startsAt,
          endsAt: shift.endsAt,
        });
    }
  }
  return out;
}
