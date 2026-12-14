import type { PoolClient } from 'pg';
import { PM_CAP, type ActorContext } from '@uptimo/domain';
import { canSuggestPmDate } from '@uptimo/domain/pm-lifecycle';
import {
  pmNextBest,
  pmNextBestWindow,
  PM_MACHINE_GAP_DAYS,
  type PmNextBest,
  type PmNextBestInput,
} from '@uptimo/domain/pm-next-best';
import { addDays, plantDayOf, type PmNextBestReply } from '@uptimo/shared';
import { refuse, type Refusal } from '../../kernel/index.js';
import { activePeople, tenantInfo } from '../identity/index.js';
import { machinesByIds, pmPlansByIds } from '../plant/index.js';
import { openBreakdownsOfMachine, pmTicketsForCalendar } from '../tickets/index.js';
import { FORBIDDEN, UNKNOWN } from './commands.js';
import { toleranceOf } from './core.js';
import { rosterAvailability } from './ports.js';
import { pmBlocks } from './repo/assignments.js';
import { occurrenceById } from './repo/occurrences.js';
import { openOccurrencesBetween, ticketsOfOccurrences } from './repo/reads.js';

/** The states in which production may still name another date (ADR 0095). */
const MOVABLE = new Set(['proposed', 'notified', 'confirmed']);
const NOT_MOVABLE = refuse(409, 'conflict', 'This PM can no longer be given another date');
/** The people a PM is planned on: the maintenance team. */
const PM_TEAM = 'maintenance';

/** A planned PM that holds a day: a date still open, or an open PM job that belongs to no date. */
interface Held {
  machineId: string;
  day: string;
}

/**
 * Every other planned PM of the plant between two days: the open dates, and the open PM jobs raised without a date
 * (the old generator's, or a calendar move), which the calendar counts too. A job that belongs to a date is that
 * date and is counted once.
 */
async function heldDays(
  client: PoolClient,
  tenantId: string,
  q: { exceptId: string; from: string; to: string; timeZone: string },
): Promise<Held[]> {
  const dates = await openOccurrencesBetween(client, tenantId, q);
  const jobs = await pmTicketsForCalendar(client, tenantId);
  const linked = await ticketsOfOccurrences(
    client,
    tenantId,
    jobs.map((job) => job.ticketId),
  );
  const loose = jobs
    .filter((job) => !linked.has(job.ticketId))
    .map((job) => ({
      machineId: job.machineId,
      day: job.scheduledOn ?? plantDayOf(job.reportedAt.toISOString(), q.timeZone),
    }))
    .filter((job) => job.day >= q.from && job.day <= q.to);
  return [
    ...dates
      .filter((date) => date.id !== q.exceptId)
      .map((date) => ({ machineId: date.machineId, day: date.plannedOn })),
    ...loose,
  ];
}

/** How many maintenance people are free on each day: not on a confirmed or locked PM, not away on the roster. */
async function freePeopleByDay(
  client: PoolClient,
  tenantId: string,
  q: { exceptId: string; from: string; to: string },
): Promise<(day: string) => number> {
  const team = (await activePeople(client, tenantId)).filter((person) => person.team === PM_TEAM);
  const personIds = team.map((person) => person.id);
  const taken = new Map<string, Set<string>>();
  const take = (day: string, personId: string): void => {
    if (!personIds.includes(personId)) return;
    taken.set(day, (taken.get(day) ?? new Set()).add(personId));
  };
  for (const block of await pmBlocks(client, tenantId, q))
    if (block.occurrenceId !== q.exceptId) take(block.day, block.personId);
  if (personIds.length > 0)
    for (const row of await rosterAvailability(client, tenantId, { ...q, personIds }))
      if (!row.available) take(row.day, row.personId);
  return (day) => personIds.length - (taken.get(day)?.size ?? 0);
}

/** What the facts of one refused date are read for. */
interface Subject {
  id: string;
  machineId: string;
  cell: string | null;
  refusedOn: string;
  today: string;
  toleranceDays: number;
  timeZone: string;
}

/** The facts the rule asks for, one read each for the whole window (never one per day). */
async function factsFor(
  client: PoolClient,
  tenantId: string,
  subject: Subject,
): Promise<Pick<PmNextBestInput, 'days' | 'machinePmDays' | 'openBreakdowns'>> {
  const { cell, today, timeZone } = subject;
  const window = pmNextBestWindow(subject.refusedOn, subject.toleranceDays);
  const from = window.from > today ? window.from : addDays(today, 1);
  // The machine's own PMs matter up to the gap either side of a day, so the read reaches that much further.
  const held = await heldDays(client, tenantId, {
    exceptId: subject.id,
    from: addDays(from, -PM_MACHINE_GAP_DAYS),
    to: addDays(window.to, PM_MACHINE_GAP_DAYS),
    timeZone,
  });
  const machines = await machinesByIds(client, tenantId, [
    ...new Set(held.map((h) => h.machineId)),
  ]);
  const cells = new Map(machines.map((machine) => [machine.id, machine.cell]));
  const freePeople = await freePeopleByDay(client, tenantId, {
    exceptId: subject.id,
    from,
    to: window.to,
  });
  const breakdowns = await openBreakdownsOfMachine(client, tenantId, subject.machineId);

  const days = [];
  for (let day = from; day <= window.to; day = addDays(day, 1)) {
    const others = held.filter((h) => h.day === day);
    days.push({
      day,
      plantPms: others.length,
      cellPms: cell === null ? 0 : others.filter((h) => cells.get(h.machineId) === cell).length,
      freePeople: freePeople(day),
    });
  }
  return {
    days,
    machinePmDays: held.filter((h) => h.machineId === subject.machineId).map((h) => h.day),
    openBreakdowns: breakdowns.map((b) => ({
      expectedOn: b.expectedBackAt ? plantDayOf(b.expectedBackAt.toISOString(), timeZone) : null,
    })),
  };
}

/** The rule's answer as the route returns it; the cost stays inside the rule. */
function replyOf(subject: Subject, cap: number, result: PmNextBest): PmNextBestReply {
  const head = {
    occurrenceId: subject.id,
    refusedOn: subject.refusedOn,
    today: subject.today,
    toleranceDays: subject.toleranceDays,
    cap,
  };
  if (!result.found)
    return {
      ...head,
      found: false,
      wide: true,
      suggestions: [],
      reason: result.reason,
      blockedBy: result.blockedBy,
    };
  return {
    ...head,
    found: true,
    wide: result.wide,
    suggestions: result.suggestions.map(({ cost: _cost, ...rest }) => rest),
    reason: null,
    blockedBy: null,
  };
}

/**
 * The days to offer when production refuses a planned PM's date (ADR 0098): the other planned PMs, their machines'
 * cells, the people, the roster and the machine's open breakdowns, handed to the pure rule. Nothing is written, and
 * `propose-date` does not depend on the answer: production may still name any working day.
 */
export async function pmNextBestFor(
  client: PoolClient,
  q: {
    tenantId: string;
    id: string;
    actor: ActorContext;
    now: Date;
    /** The plant's PMs per day; the platform's one a day until it is a plant setting. */
    cap?: number;
  },
): Promise<PmNextBestReply | Refusal> {
  const { tenantId, cap = PM_CAP } = q;
  const occ = await occurrenceById(client, tenantId, q.id);
  if (!occ) return UNKNOWN;
  const machine = (await machinesByIds(client, tenantId, [occ.machineId]))[0];
  const cell = machine?.cell ?? null;
  if (!canSuggestPmDate(q.actor, cell)) return FORBIDDEN;
  if (!MOVABLE.has(occ.state) || occ.ticketId) return NOT_MOVABLE;

  const { time_zone: timeZone } = await tenantInfo(client, tenantId);
  const plan = (await pmPlansByIds(client, tenantId, [occ.planId])).get(occ.planId);
  const subject: Subject = {
    id: occ.id,
    machineId: occ.machineId,
    cell,
    refusedOn: occ.plannedOn,
    today: plantDayOf(q.now.toISOString(), timeZone),
    toleranceDays: toleranceOf(plan),
    timeZone,
  };
  const facts = await factsFor(client, tenantId, subject);
  const result = pmNextBest({
    refusedOn: subject.refusedOn,
    today: subject.today,
    toleranceDays: subject.toleranceDays,
    ...facts,
    cap,
  });
  return replyOf(subject, cap, result);
}
