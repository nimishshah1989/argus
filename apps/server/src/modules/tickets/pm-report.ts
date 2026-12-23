import { apiError, PM_METER_READING, type PmChecklistItem, type PmReport } from '@uptimo/shared';
import { mandatoryMissing, outOfLimit, pointName } from '@uptimo/domain/pm-checklist';
import type { PmPlan } from '../plant/index.js';
import type { Outcome } from './mapper.js';

/**
 * The stored object of a PM report (49c, R8; ADR 0097), built from the plan and the checklist the job uses: the
 * totals are the checklist's, the person is the session's, every id is checked against the list, a mandatory point
 * left out is a refusal, and the readings outside their limits are worked out here.
 */

/** The reserved reading key of the machine's meter (R6/R8); it is not a checklist item. */
const METER_READING = PM_METER_READING;

export function invalid(message: string, field: string): Outcome {
  return { status: 422, body: apiError('validation', message, field) };
}

type Reading = Extract<PmChecklistItem, { kind: 'reading' }>;

interface ChecklistIndex {
  items: readonly PmChecklistItem[];
  ticks: Set<string>;
  readings: Set<string>;
  tickCount: number;
  meterNeeded: boolean;
}

/** What the plan accepts: tick ids, reading item ids and whether a meter reading belongs on the report. */
function indexOf(plan: PmPlan | null, checklist: readonly PmChecklistItem[]): ChecklistIndex {
  const index: ChecklistIndex = {
    items: checklist,
    ticks: new Set(),
    readings: new Set(),
    tickCount: 0,
    meterNeeded: plan?.meterInterval != null,
  };
  for (const item of checklist) {
    if (item.kind === 'tick') {
      index.ticks.add(item.id);
      index.tickCount += 1;
    } else {
      index.readings.add(item.id);
    }
  }
  return index;
}

/** What the report says that the plan does not accept: an unticked point or a reading that is not on the list. */
function checklistProblem(
  undone: string[],
  readings: Record<string, number>,
  index: ChecklistIndex,
): { message: string; field: string } | null {
  if (undone.some((id) => !index.ticks.has(id)))
    return { message: 'That point is not on this plan’s checklist', field: 'undone' };
  const stray = Object.keys(readings).find(
    (key) => key !== METER_READING && !index.readings.has(key),
  );
  if (stray) return { message: 'That reading is not on this plan’s checklist', field: 'readings' };
  if (index.meterNeeded && typeof readings[METER_READING] !== 'number')
    return { message: 'A meter reading is required for this plan', field: 'readings.meter' };
  return mandatoryProblem(mandatoryMissing(index.items, { undone, readings }));
}

/** One refusal that names every mandatory point left out, so the technician sees the whole list at once. */
function mandatoryProblem(missing: PmChecklistItem[]): { message: string; field: string } | null {
  if (missing.length === 0) return null;
  return {
    message: `These points must be done before the PM is closed: ${missing.map(pointName).join('; ')}`,
    field: missing.some((item) => item.kind === 'tick') ? 'undone' : 'readings',
  };
}

function commentsOf(input: PmReport | undefined): string | null {
  return input?.comments?.trim() || null;
}

/**
 * A plan row that is gone leaves no checklist to check against: the close stores nothing it cannot verify (R8: the
 * job is never a dead end), rather than accepting ids for a plan that no longer exists.
 */
function emptyReport(input: PmReport | undefined, doneBy: string | null): PmReport {
  return { total: 0, undone: [], readings: {}, comments: commentsOf(input), doneBy };
}

/**
 * A job whose machine has no plan at all has nothing to derive against. Its report keeps what the caller recorded
 * (46b's contract, which clients built before 49c rely on); only the person is still taken from the session, so no
 * body can claim someone else closed the job.
 */
function recordedReport(input: PmReport | undefined, doneBy: string | null): PmReport {
  return {
    total: input?.total ?? 0,
    undone: [...new Set(input?.undone ?? [])],
    readings: { ...(input?.readings ?? {}) },
    comments: commentsOf(input),
    doneBy,
  };
}

/** The stored object of R8: the plan's totals, the person derived from the session, the plan id it moved. */
export function storedReport(
  plan: PmPlan | null,
  input: PmReport | undefined,
  items: readonly PmChecklistItem[],
  doneBy: string | null,
): { report: PmReport; outside: Reading[] } | Outcome {
  // Without a plan the report is the caller's own record: limits are the checklist's, so none is known here.
  if (!plan)
    return {
      report:
        input?.planId === undefined ? recordedReport(input, doneBy) : emptyReport(input, doneBy),
      outside: [],
    };
  const index = indexOf(plan, items);
  const undone = [...new Set(input?.undone ?? [])];
  const readings = { ...(input?.readings ?? {}) };
  const problem = checklistProblem(undone, readings, index) ?? remarksProblem(input, index.items);
  if (problem) return invalid(problem.message, problem.field);
  const outside = outOfLimit(index.items, readings);
  return {
    outside,
    report: {
      total: index.tickCount,
      undone,
      readings,
      comments: commentsOf(input),
      doneBy,
      planId: plan.id,
      ...(outside.length > 0 ? { outOfLimit: outside.map((item) => item.id) } : {}),
      ...remarksOf(input, undone),
      // ADR 0276 rule 5: a report filed now waits for its signatures; one with no `signoffs` was filed before
      // sign-off was in the app and says so instead.
      signoffs: {},
      asked: { title: plan.title, items: [...items] },
    },
  };
}

/** A note on a point that is not on the list, or a comment on a section the form does not have (ADR 0276). */
function remarksProblem(
  input: PmReport | undefined,
  items: readonly PmChecklistItem[],
): { message: string; field: string } | null {
  const ids = new Set(items.map((item) => item.id));
  if (Object.keys(input?.notes ?? {}).some((id) => !ids.has(id)))
    return { message: 'That note is for a point not on this plan’s checklist', field: 'notes' };
  const sections = new Set(items.flatMap((item) => (item.section ? [item.section] : [])));
  if (Object.keys(input?.sectionComments ?? {}).some((name) => !sections.has(name)))
    return { message: 'That section is not on this plan’s form', field: 'sectionComments' };
  return null;
}

/**
 * The notes and section comments that say something, and the reason points were not done (kept only when one is);
 * each left out when empty.
 */
function remarksOf(
  input: PmReport | undefined,
  undone: readonly string[],
): Pick<PmReport, 'notes' | 'sectionComments' | 'undoneReason'> {
  const notes = said(input?.notes);
  const sections = said(input?.sectionComments);
  const reason = undone.length > 0 ? input?.undoneReason?.trim() : undefined;
  return {
    ...(notes ? { notes } : {}),
    ...(sections ? { sectionComments: sections } : {}),
    ...(reason ? { undoneReason: reason } : {}),
  };
}

function said(values: Record<string, string> | undefined): Record<string, string> | null {
  const kept = Object.entries(values ?? {})
    .map(([key, text]) => [key, text.trim()] as const)
    .filter(([, text]) => text.length > 0);
  return kept.length > 0 ? Object.fromEntries(kept) : null;
}
