import { pmNextDue, pmToleranceDays, pmWithinWindow, type PmOccurrenceStage } from '@uptimo/shared';
import {
  addDays,
  dayOfWeek,
  ENDED_STAGES,
  PM_WORKING_DAYS,
  typedOccurrences,
  type PmTypedCalendarPlan,
} from './pm-rounds.js';
// The PM calendar's pure shape (ticket 50a, R2/R5; ADR 0148): the plant's planned PM dates are the truth. A machine
// with no live date falls back to its effective plan's next due, and an open PM job no date holds shows as itself.
// An over-cap day is crowded and gets the nearest free working day inside its tolerance, never before today.
export interface PmCalendarPlan {
  planId: string;
  machineId: string;
  machineCode: string;
  title: string;
  /** ISO instant; its plant-local day is the next-due anchor. */
  createdAt: string;
  lastDoneOn: string | null;
  intervalDays: number | null;
}
export interface PmCalendarTicket {
  ticketId: string;
  machineId: string;
  machineCode: string;
  title: string;
  scheduledOn: string;
  /** `status !== 'open'` or `started_at` set: the server refuses to move it (R3). */
  started: boolean;
}
/** One planned PM date (`pm_occurrence`, ADR 0095) as the calendar reads it. */
export interface PmCalendarDate {
  occurrenceId: string;
  planId: string;
  machineId: string;
  machineCode: string;
  title: string;
  plannedOn: string;
  /** The day it was due (ADR 0099 target, or the day before its first move); null when it never moved. */
  targetOn?: string | null;
  toleranceDays: number;
  stage: PmOccurrenceStage;
  ticketId: string | null;
  /** Its job's status: a raised job nobody has started still reads as scheduled. */
  jobStatus?: string;
  /** The PM type's name (ADR 0278); absent on the full PM. */
  typeName?: string;
}
export interface PmCalendarOptions {
  from: string;
  to: string;
  today: string;
  timeZone: string;
  /** One PM per working day (R5); the plant's setting is a later slice. */
  cap?: number;
  /** Sunday 0; Monday–Saturday is the platform's default (R4). */
  workingDays?: readonly number[];
  /** The machines' other PM types (ADR 0278), planned round after round. */
  typed?: readonly PmTypedCalendarPlan[];
}
export interface PmOccurrence {
  occurrenceId: string | null;
  stage: PmOccurrenceStage | null;
  planId: string | null;
  machineId: string;
  machineCode: string;
  title: string;
  dueOn: string;
  scheduledOn: string;
  toleranceDays: number;
  ticketId: string | null;
  /** The status of a planned date's job, once one is raised. */
  jobStatus?: string;
  status: 'planned' | 'open';
  movable: boolean;
  crowded: boolean;
  suggestedOn: string | null;
  typeName?: string;
  /** On a round no date holds yet: production is not asked about this type, so it waits for nobody. */
  direct?: true;
}

/** The platform's default: one PM a day (R5). */
export const PM_CAP = 1;
// Forward first, then backward; inside the tolerance and never before today.
export function pmSuggestDate(input: {
  scheduledOn: string;
  dueOn: string;
  toleranceDays: number;
  today: string;
  occupied: ReadonlySet<string>;
  workingDays?: readonly number[];
}): string | null {
  const workingDays = input.workingDays ?? PM_WORKING_DAYS;
  const search = (step: 1 | -1): string | null => {
    for (let n = 1; n <= input.toleranceDays; n += 1) {
      const day = addDays(input.scheduledOn, step * n);
      if (day < input.today) continue;
      if (!workingDays.includes(dayOfWeek(day))) continue;
      if (!pmWithinWindow(day, input.dueOn, input.toleranceDays)) continue;
      if (input.occupied.has(day)) continue;
      return day;
    }
    return null;
  };
  return search(1) ?? search(-1);
}
function planOccurrence(
  plan: PmCalendarPlan,
  ticket: PmCalendarTicket | undefined,
  timeZone: string,
): PmOccurrence | null {
  if (plan.intervalDays === null) return null;
  const dueOn = pmNextDue(plan, timeZone);
  if (!dueOn) return null;
  return {
    occurrenceId: null,
    stage: null,
    planId: plan.planId,
    machineId: plan.machineId,
    machineCode: plan.machineCode,
    title: ticket?.title ?? plan.title,
    dueOn,
    scheduledOn: ticket?.scheduledOn ?? dueOn,
    toleranceDays: pmToleranceDays(plan.intervalDays),
    ticketId: ticket?.ticketId ?? null,
    status: ticket ? 'open' : 'planned',
    movable: ticket ? !ticket.started : true,
    crowded: false,
    suggestedOn: null,
  };
}
function ticketOccurrence(
  plan: PmCalendarPlan | undefined,
  ticket: PmCalendarTicket,
  timeZone: string,
): PmOccurrence {
  const dueOn = plan ? (pmNextDue(plan, timeZone) ?? ticket.scheduledOn) : ticket.scheduledOn;
  return {
    occurrenceId: null,
    stage: null,
    planId: plan?.planId ?? null,
    machineId: ticket.machineId,
    machineCode: ticket.machineCode,
    title: ticket.title,
    dueOn,
    scheduledOn: ticket.scheduledOn,
    toleranceDays: pmToleranceDays(plan?.intervalDays ?? null),
    ticketId: ticket.ticketId,
    status: 'open',
    movable: !ticket.started && (plan === undefined || plan.intervalDays !== null),
    crowded: false,
    suggestedOn: null,
  };
}

/** The stages a date can still be moved from: the lifecycle's `move` (ADR 0095); a locked one with no job too (0096). */
const MOVABLE_STAGES: ReadonlySet<PmOccurrenceStage> = new Set([
  'proposed',
  'notified',
  'confirmed',
  'locked',
  'assigned',
]);
function dateOccurrence(date: PmCalendarDate): PmOccurrence {
  return {
    occurrenceId: date.occurrenceId,
    stage: date.stage,
    planId: date.planId,
    machineId: date.machineId,
    machineCode: date.machineCode,
    title: date.title,
    dueOn: date.targetOn ?? date.plannedOn,
    scheduledOn: date.plannedOn,
    toleranceDays: date.toleranceDays,
    ticketId: date.ticketId,
    ...(date.jobStatus ? { jobStatus: date.jobStatus } : {}),
    status: date.stage === 'in_progress' ? 'open' : 'planned',
    movable: MOVABLE_STAGES.has(date.stage),
    crowded: false,
    suggestedOn: null,
    ...(date.typeName ? { typeName: date.typeName } : {}),
  };
}

function occurrencesOf(
  plans: readonly PmCalendarPlan[],
  tickets: readonly PmCalendarTicket[],
  dates: readonly PmCalendarDate[],
  timeZone: string,
): PmOccurrence[] {
  const shown = dates.filter((date) => date.stage !== 'cancelled');
  // A machine with a live date is planned by its dates; its plan's projection would be a second, invented PM.
  // A date of another PM type says nothing about the full PM (ADR 0278).
  const dated = new Set(
    shown
      .filter((date) => !ENDED_STAGES.has(date.stage) && !date.typeName)
      .map((date) => date.machineId),
  );
  // A job a date holds prints once, as its date.
  const held = new Set(dates.flatMap((date) => (date.ticketId ? [date.ticketId] : [])));
  const planByMachine = new Map<string, PmCalendarPlan>();
  for (const plan of plans)
    if (!planByMachine.has(plan.machineId)) planByMachine.set(plan.machineId, plan);
  const ticketByMachine = new Map<string, PmCalendarTicket>();
  for (const ticket of tickets)
    if (!held.has(ticket.ticketId) && !ticketByMachine.has(ticket.machineId))
      ticketByMachine.set(ticket.machineId, ticket);

  const handled = new Set<string>(dated);
  const occurrences: PmOccurrence[] = shown.map(dateOccurrence);
  for (const plan of planByMachine.values()) {
    if (handled.has(plan.machineId)) continue;
    const occurrence = planOccurrence(plan, ticketByMachine.get(plan.machineId), timeZone);
    if (!occurrence) continue;
    handled.add(plan.machineId);
    occurrences.push(occurrence);
  }
  for (const ticket of ticketByMachine.values())
    if (!handled.has(ticket.machineId))
      occurrences.push(ticketOccurrence(planByMachine.get(ticket.machineId), ticket, timeZone));
  return occurrences;
}
/**
 * A full PM that still needs its day: an ended date prints, but frees its day for another machine. The plant's one PM a
 * day is about the full PM, which stops a machine for a shift; a short PM of another type takes no one's day (ADR 0278).
 */
const live = (item: PmOccurrence): boolean =>
  !item.typeName && (item.stage === null || !ENDED_STAGES.has(item.stage));

function markLoad(
  occurrences: readonly PmOccurrence[],
  options: PmCalendarOptions,
  cap: number,
  workingDays: readonly number[],
): void {
  const load = new Map<string, number>();
  for (const item of occurrences.filter(live))
    load.set(item.scheduledOn, (load.get(item.scheduledOn) ?? 0) + 1);
  const occupied = new Set(
    [...load.entries()].filter(([, count]) => count >= cap).map(([day]) => day),
  );
  for (const item of occurrences) {
    item.crowded = live(item) && (load.get(item.scheduledOn) ?? 0) > cap;
    item.suggestedOn =
      item.crowded && item.movable
        ? pmSuggestDate({
            scheduledOn: item.scheduledOn,
            dueOn: item.dueOn,
            toleranceDays: item.toleranceDays,
            today: options.today,
            occupied,
            workingDays,
          })
        : null;
  }
}

// Every live PM counts towards the load; only the asked range is returned, and `crowded` follows the item's day.
// `dates` are the plant's planned PM dates around the range (ADR 0148); a plant with none is planned by its plans.
export function pmCalendar(
  plans: readonly PmCalendarPlan[],
  tickets: readonly PmCalendarTicket[],
  options: PmCalendarOptions,
  dates: readonly PmCalendarDate[] = [],
): { items: PmOccurrence[]; cap: number } {
  const cap = options.cap ?? PM_CAP;
  const workingDays = options.workingDays ?? PM_WORKING_DAYS;
  const occurrences = [
    ...occurrencesOf(plans, tickets, dates, options.timeZone),
    ...typedOccurrences(options.typed ?? [], dates, { ...options, workingDays }),
  ];
  markLoad(occurrences, options, cap, workingDays);
  const items = occurrences
    .filter((item) => item.scheduledOn >= options.from && item.scheduledOn <= options.to)
    .sort(
      (a, b) =>
        a.scheduledOn.localeCompare(b.scheduledOn) ||
        a.machineCode.localeCompare(b.machineCode) ||
        (a.planId ?? '').localeCompare(b.planId ?? '') ||
        (a.occurrenceId ?? '').localeCompare(b.occurrenceId ?? ''),
    );
  return { items, cap };
}
export interface PmEffectivePlan {
  id: string;
  machineId: string | null;
  category: string | null;
  active: boolean;
  updatedAt: string | Date;
}
const newestFirst = (a: PmEffectivePlan, b: PmEffectivePlan): number =>
  new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime();
// The pure twin of `pmPlansForScheduling` (R3): the active machine plan, else the newest category plan.
export function effectivePmPlan<T extends PmEffectivePlan>(
  plans: readonly T[],
  machine: { id: string; category: string | null; status?: string },
): T | null {
  if (machine.status === 'scrapped') return null;
  const active = plans.filter((plan) => plan.active);
  const own = active.filter((plan) => plan.machineId === machine.id).sort(newestFirst)[0];
  if (own) return own;
  if (!machine.category) return null;
  return (
    active
      .filter((plan) => plan.machineId === null && plan.category === machine.category)
      .sort(newestFirst)[0] ?? null
  );
}
