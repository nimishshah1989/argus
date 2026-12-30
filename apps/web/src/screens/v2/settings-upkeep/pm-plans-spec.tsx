import { pmNextDue, pmPlanReplySchema, type PmPlanReply } from '@uptimo/shared/pm';
import type { PmOccurrenceReply } from '@uptimo/shared';
import type { MachineReply } from '@uptimo/shared/plant-settings';
import type { CrudCtx, CrudSpec } from '../../../patterns/crud-spec.js';

/** The one next-due rule (50 R2), shared with the calendar and the server; 49a's name stays for its screen. */
export const pmPlanNextDue = pmNextDue;

/** The planned PM states still waiting to be done. */
const OPEN_STATES = new Set<PmOccurrenceReply['state']>([
  'proposed',
  'notified',
  'confirmed',
  'locked',
]);

/** What the next-date rule reads of a stored planned PM date. */
export type PmPlanDate = Pick<PmOccurrenceReply, 'planId' | 'plannedOn' | 'state'>;

/**
 * A plan's next PM date: its earliest stored date still to be done, as the PM dates screen and the workbook show it
 * (ADR 0249). Only a plan with no stored date at all falls back to the interval rule; a plan whose dates are all done
 * or missed has no next date.
 */
export function pmPlanNextDate(
  plan: PmPlanReply,
  dates: readonly PmPlanDate[],
  timeZone?: string,
): string | null {
  const own = dates.filter((date) => date.planId === plan.id);
  if (own.length === 0) return pmPlanNextDue(plan, timeZone);
  const open = own.filter((date) => OPEN_STATES.has(date.state)).map((date) => date.plannedOn);
  return open.sort()[0] ?? null;
}

/** The plant's PM plans (ticket 49a): one recurring plan per machine or category, edited on a generated page. */

const machines = { key: 'machines', path: '/api/v1/machines' };
/** "21 Dec" for a day this year, "10 Feb 2027" for another year: the way every other Settings page writes a date
 *  (design sweep, 29-30 Dec). */
function shortDay(day: string): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return day;
  const thisYear = day.slice(0, 4) === String(new Date().getFullYear());
  return new Date(`${day}T00:00:00Z`).toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'short',
    ...(thisYear ? {} : { year: 'numeric' as const }),
    timeZone: 'UTC',
  });
}

/** The plant's stored PM dates, so "Next due" is the date the plant planned, not one worked out from the interval. */
const pmDates = { key: 'pm-plan-dates', path: '/api/v1/pm/occurrences' };

const machineRows = (c: CrudCtx): MachineReply[] =>
  (c.lookups.machines as MachineReply[] | undefined) ?? [];

const machineCode = (c: CrudCtx, id: string | null): string | null => {
  if (!id) return null;
  return machineRows(c).find((machine) => machine.id === id)?.code ?? null;
};

const planDates = (c: CrudCtx): PmPlanDate[] =>
  (c.lookups.pmDates as PmPlanDate[] | undefined) ?? [];

const nextDate = (row: PmPlanReply, c: CrudCtx): string | null =>
  pmPlanNextDate(row, planDates(c), c.timeZone);

const targetText = (row: PmPlanReply, c: CrudCtx): string =>
  machineCode(c, row.machineId) ??
  (row.category
    ? c.t('pm.plans.categoryPlan', { category: row.category })
    : c.t('pm.plans.noTarget'));

export const pmPlansSpec: CrudSpec<PmPlanReply> = {
  key: 'pm-plans',
  path: '/api/v1/settings/pm-plans',
  schema: pmPlanReplySchema,
  titleKey: 'pm.plans.title',
  emptyKey: 'pm.plans.empty',
  addKey: 'pm.plans.add',
  footnoteKey: 'plant.audit',
  lookups: { machines, pmDates },
  fields: [
    { name: 'title', labelKey: 'pm.plans.field.title', required: true },
    {
      name: 'machineId',
      labelKey: 'pm.plans.field.machine',
      kind: 'choice',
      choices: (c) =>
        machineRows(c)
          .filter((machine) => machine.active)
          .map((machine) => ({ value: machine.id, label: machine.code }))
          .sort((a, b) => a.label.localeCompare(b.label)),
    },
    { name: 'category', labelKey: 'pm.plans.field.category' },
    { name: 'intervalDays', labelKey: 'pm.plans.field.interval', required: true, kind: 'number' },
    { name: 'standardMinutes', labelKey: 'pmtypes.field.minutes', kind: 'number' },
    { name: 'meterInterval', labelKey: 'pm.plans.field.meterInterval', kind: 'number' },
    { name: 'meterTolerance', labelKey: 'pm.plans.field.meterTolerance', kind: 'number' },
    { name: 'lastMeterReading', labelKey: 'pm.plans.field.lastMeterReading', kind: 'number' },
    { name: 'lastDoneOn', labelKey: 'pm.plans.field.lastDone', kind: 'date' },
  ],
  hidden: {
    checklist:
      'A plan’s checklist comes from a PM report and is shown on the PM job; the generated form has no list editor yet.',
  },
  readOnly: {
    createdAt:
      'The plan’s clock anchor; an imported plan may start in the future, so the form never edits it.',
  },
  // The machine sits under the title (two short facts in one cell, like People), so the list fits a laptop (29 Dec).
  look: (row, c) => ({ title: row.title, sub: targetText(row, c) }),
  columns: [
    // Short cells so the list fits a laptop (29 Dec): the header names the unit, and the next and last dates share
    // one cell, the next one first.
    {
      labelKey: 'pm.plans.field.interval',
      cell: (row) => row.intervalDays ?? '',
      sortKey: (row) => row.intervalDays ?? 0,
    },
    {
      labelKey: 'pm.plans.field.nextDue',
      cell: (row, c) => (
        <>
          {shortDay(nextDate(row, c) ?? '')}
          {row.lastDoneOn ? (
            <span className="v2-crud-sub">
              {c.t('pm.plans.lastOn', { date: shortDay(row.lastDoneOn) })}
            </span>
          ) : null}
        </>
      ),
      sortKey: (row, c) => nextDate(row, c) ?? '',
    },
    {
      labelKey: 'pm.plans.field.checklist',
      cell: (row) => row.checklist.length,
      sortKey: (row) => row.checklist.length,
    },
  ],
  search: {
    labelKey: 'pm.plans.search',
    text: (row, c) => `${row.title} ${targetText(row, c)}`,
  },
};
