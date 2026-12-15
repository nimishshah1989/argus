import { effectivePmPlan } from '@uptimo/domain';
import { computePmCompliance, judgedInWindow } from '@uptimo/domain/pm-compliance';
import { isProduction } from '@uptimo/domain/machine-facts';
import { pmNextDue } from '@uptimo/shared';
import { begin, countText, type AuditRegister, type Cell, type PackInput } from './common.js';

/**
 * PM plan against done, from the plant's planned PM dates and the PM work orders no date holds (the same rows and the
 * same rule as the PM compliance figure on the analytics pages, ticket 50 R6 and ADR 0148): done inside the planned
 * day's tolerance is on time, before it early, after it late. A visit done with no checklist report is still a done
 * visit; the column says the checklist is not on file.
 */

const LABELS = {
  onTime: 'On time',
  early: 'Early',
  late: 'Late',
  overdue: 'Not done',
  cancelled: 'Cancelled',
  pending: 'Not yet due',
} as const;

export function pmRegister(input: PackInput): AuditRegister {
  const reg = begin(input, 'pm');
  const { data, from, to } = input;
  const code = new Map(data.machines.map((m) => [m.id, m.code]));
  const withChecklist = new Set(input.pmReports.map((r) => r.id));
  // A visit is judged as of the period's end, never of a day that has not come yet.
  const asOf = to < input.generatedOn ? to : input.generatedOn;
  const rows: Cell[][] = judgedInWindow(data, { from, to, asOf })
    .filter((j) => j.pm !== null)
    .map((j) => {
      // Done on prints only for a close the outcome counts (by the period's end): the row and the counts then agree.
      const counted = j.pm === 'onTime' || j.pm === 'early' || j.pm === 'late';
      const closed = counted ? j.doneOn : null;
      const days =
        closed === null
          ? null
          : Math.round((Date.parse(closed) - Date.parse(j.scheduledOn)) / 86_400_000);
      return [
        j.machineId === null ? '-' : (code.get(j.machineId) ?? '-'),
        j.scheduledOn,
        closed,
        days,
        LABELS[j.pm!],
        closed === null
          ? null
          : j.ticketId !== null && withChecklist.has(j.ticketId)
            ? 'On file'
            : 'Not on file',
      ];
    });
  reg.columns = ['Machine', 'Scheduled', 'Done on', 'Days from schedule', 'Result', 'Checklist'];
  reg.rows = rows;
  const counts = computePmCompliance(data, { from, to, asOf }).value.pm;
  reg.figure = counts.pct;
  reg.summary = [
    `${counts.onTime} on time, ${counts.early} early, ${counts.late} late, ${counts.overdue} not done, ${counts.cancelled} cancelled, ${counts.pending} not yet due`,
    counts.pct === null
      ? 'PM compliance: no visit was due in the period'
      : `PM compliance in the period: ${counts.pct}% (on time, out of every visit judged; the same rule as the analytics pages)`,
  ];
  const noChecklist = rows.filter((r) => r[5] === 'Not on file').length;
  const gap = (n: number, text: string): void => void (n > 0 && reg.gaps.push(text));
  gap(
    noChecklist,
    `${countText(noChecklist, 'done visit has', 'done visits have')} no checklist report on file`,
  );
  const plans = data.pmPlans ?? [];
  let noPlan = 0;
  let noInterval = 0;
  for (const m of data.machines.filter((x) => isProduction(x) && x.status === 'active')) {
    const plan = effectivePmPlan(plans, m);
    if (plan === null) noPlan += 1;
    else if (pmNextDue(plan, data.timeZone) === null) noInterval += 1;
  }
  gap(
    noPlan,
    `${countText(noPlan, 'active CNC machine has', 'active CNC machines have')} no PM plan`,
  );
  gap(noInterval, `${countText(noInterval, 'plan has', 'plans have')} no interval, so no due date`);
  return reg;
}
