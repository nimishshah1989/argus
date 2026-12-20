import type { EditReportBody } from '@uptimo/shared';
import type { BreakdownReport } from '../../../api.js';
import { DONE_SLOTS } from '../../../components/reportFields.js';
import { typedMinutes, type AddValues } from '../breakdown-add/model.js';

/**
 * Bhaven's review row 56 (ADR 0214): the old platform's form, filled in from a breakdown's report, saved with
 * `PUT /api/v1/tickets/:id/report`. Only the fields the person changed are sent, so a value the form cannot show
 * (an old free-text "observed by", a fourth "done by") stays as it is.
 */
export type EditValues = AddValues;

const named = (report: BreakdownReport, role: 'done' | 'supported'): string[] =>
  report.people.filter((p) => p.role === role).map((p) => p.personId);

const minutesText = (value: number | null): string => (value == null ? '' : String(value));

/** The form as the report reads now. */
export function editValues(report: BreakdownReport): EditValues {
  const done = named(report, 'done');
  return {
    machineId: report.machineId,
    stoppedAt: '',
    problem: report.problem,
    observedBy: report.observedBy ?? '',
    correctiveAction: report.correctiveAction ?? '',
    doneBy: Array.from({ length: DONE_SLOTS }, (_, i) => done[i] ?? ''),
    supportedBy: named(report, 'supported')[0] ?? '',
    downtimeMin: minutesText(report.downtimeMin),
    responseMin: minutesText(report.responseMin),
    repairMin: minutesText(report.repairMin),
    breakdownCategory: report.breakdownCategory ?? '',
    failureComponent: report.maintCode ?? report.failureComponent ?? '',
    spareUsed: report.spareUsed ?? '',
    handoverName: '',
    date: report.date,
    shiftCode: report.shiftCode,
  };
}

/** What the old form required: date, problem, downtime, category and code (machine and time are not edited here). */
export function editReady(values: EditValues): boolean {
  return Boolean(
    /^\d{4}-\d{2}-\d{2}$/.test(values.date) &&
    values.problem.trim() &&
    typedMinutes(values.downtimeMin) !== null &&
    values.breakdownCategory &&
    values.failureComponent.trim(),
  );
}

type Edits = EditReportBody['report'];
const CATEGORIES = ['E', 'M', 'E/M', 'PM'] as const;
const categoryOf = (value: string): Edits['breakdownCategory'] =>
  CATEGORIES.find((code) => code === value) ?? null;

/** A list the form shows in `slots` boxes: the boxes as typed, then whatever the form had no box for. */
function list(typed: string[], before: string[], slots: number): string[] {
  return [...new Set([...typed.filter(Boolean), ...before.slice(slots)])];
}
const same = (a: string[], b: string[]): boolean => [...a].sort().join() === [...b].sort().join();

/** The edit request: each field that differs from the report, and the reason when one is typed. */
export function editBody(
  report: BreakdownReport,
  values: EditValues,
  reason: string,
): EditReportBody {
  const was = editValues(report);
  const edits: Edits = {};
  const text = (key: 'observedBy' | 'correctiveAction' | 'spareUsed') => {
    if (values[key].trim() !== was[key].trim()) edits[key] = values[key].trim() || null;
  };
  if (values.date !== was.date) edits.date = values.date;
  if (values.shiftCode && values.shiftCode !== was.shiftCode) edits.shiftCode = values.shiftCode;
  if (values.problem.trim() !== was.problem.trim()) edits.problem = values.problem.trim();
  text('observedBy');
  text('correctiveAction');
  text('spareUsed');
  const minutes = (key: 'downtimeMin' | 'responseMin' | 'repairMin') => {
    const next = typedMinutes(values[key]);
    if (next !== typedMinutes(was[key])) {
      if (key === 'downtimeMin') edits.downtimeMin = next ?? 0;
      else edits[key] = next;
    }
  };
  minutes('downtimeMin');
  minutes('responseMin');
  minutes('repairMin');
  if (values.breakdownCategory !== was.breakdownCategory)
    edits.breakdownCategory = categoryOf(values.breakdownCategory);
  if (values.failureComponent.trim() !== was.failureComponent.trim())
    edits.maintCode = values.failureComponent.trim() || null;
  const doneBefore = named(report, 'done');
  const done = list(values.doneBy, doneBefore, DONE_SLOTS);
  if (!same(done, doneBefore)) edits.doneByPersonIds = done;
  const supportedBefore = named(report, 'supported');
  const supported = list([values.supportedBy], supportedBefore, 1);
  if (!same(supported, supportedBefore)) edits.supportedByPersonIds = supported;
  return { ...(reason.trim() ? { reason: reason.trim() } : {}), report: edits };
}

/** Nothing changed: Save has nothing to send. */
export const unchanged = (body: EditReportBody): boolean => Object.keys(body.report).length === 0;
