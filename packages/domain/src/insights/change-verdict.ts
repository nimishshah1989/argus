import { byId, daysBetween, isoOfDay, round1 } from './common.js';
import { dayNumber } from '../analytics/plant-date.js';
import { isFix } from './first-fix.js';
import type { InsightInput, InsightIntervention, InsightMachine, InsightReport } from './types.js';

/**
 * Insight 10, did the change work: for each recorded intervention (a rebuild, a new PM plan), the machine's breakdowns
 * per 30 days in the 180 days before the change against the days since it (up to 180), next to the same numbers for
 * a comparison group: the machines the maintenance head chose, else the other machines of the same make and model,
 * else of the same segment. The comparison takes out a plant-wide change (a hot summer, a new operator batch).
 *
 * The verdict is a ratio of ratios, (after ÷ before for the machine) ÷ (after ÷ before for the group), with half a
 * breakdown added to every count so a zero does not divide. It waits for 60 days after the change before it says
 * anything, because a quiet month after a rebuild proves little.
 */
export interface Side {
  machines: number;
  before: number;
  after: number;
  beforePer30: number;
  afterPer30: number;
}

export interface ChangeVerdict {
  interventionId: string;
  machineId: string;
  machineCode: string;
  changedOn: string;
  what: string;
  daysAfter: number;
  target: Side;
  control: Side & { basis: 'chosen' | 'model' | 'segment' | 'none' };
  /** Below 1: the machine improved more than the group. */
  ratio: number | null;
  /** `no-comparison`: no machine to compare against, so a change in the plant's luck cannot be told from the fix. */
  verdict: 'too-early' | 'no-comparison' | 'worked' | 'no-clear-change' | 'worse';
}

const WINDOW = 180;
const WAIT = 60;
const WORKED = 0.7;
const WORSE = 1.3;

interface Span {
  start: string;
  changed: string;
  end: string;
  afterDays: number;
}

function sideOf(
  ids: readonly string[],
  byMachine: ReadonlyMap<string, InsightReport[]>,
  span: Span,
): Side {
  let before = 0;
  let after = 0;
  for (const id of ids)
    for (const r of byMachine.get(id) ?? []) {
      if (r.date >= span.start && r.date < span.changed) before += 1;
      else if (r.date >= span.changed && r.date <= span.end) after += 1;
    }
  const n = Math.max(ids.length, 1);
  return {
    machines: ids.length,
    before,
    after,
    beforePer30: round1((before / n / WINDOW) * 30 * 100) / 100,
    afterPer30: span.afterDays === 0 ? 0 : round1((after / n / span.afterDays) * 30 * 100) / 100,
  };
}

/** after ÷ before as rates, half a breakdown added to each count; the machine count cancels out. */
const rateOf = (side: Side, afterDays: number): number =>
  (side.after + 0.5) / Math.max(afterDays, 1) / ((side.before + 0.5) / WINDOW);

function verdictOf(ratio: number | null): ChangeVerdict['verdict'] {
  if (ratio === null) return 'too-early';
  if (ratio <= WORKED) return 'worked';
  return ratio >= WORSE ? 'worse' : 'no-clear-change';
}

function controlOf(
  target: InsightMachine,
  change: InsightIntervention,
  machines: readonly InsightMachine[],
): { ids: string[]; basis: ChangeVerdict['control']['basis'] } {
  if (change.control.length > 0)
    return { ids: change.control.filter((id) => id !== target.id), basis: 'chosen' };
  const others = machines.filter((m) => m.id !== target.id && m.status !== 'scrapped');
  const sameModel = others.filter(
    (m) => target.model !== null && m.model === target.model && m.make === target.make,
  );
  if (sameModel.length > 0) return { ids: sameModel.map((m) => m.id), basis: 'model' };
  const sameSegment = others.filter((m) => target.segment !== null && m.segment === target.segment);
  return sameSegment.length > 0
    ? { ids: sameSegment.map((m) => m.id), basis: 'segment' }
    : { ids: [], basis: 'none' };
}

function verdictFor(
  change: InsightIntervention,
  target: InsightMachine,
  input: InsightInput,
  byMachine: ReadonlyMap<string, InsightReport[]>,
): ChangeVerdict {
  const changedDay = dayNumber(change.changedOn)!;
  const daysAfter = Math.min(WINDOW, daysBetween(change.changedOn, input.asOf) ?? 0);
  const span = {
    start: isoOfDay(changedDay - WINDOW),
    changed: change.changedOn,
    // `daysAfter` plant dates from the change day on, both ends counted, as `rateOf` divides by.
    end: isoOfDay(changedDay + Math.max(daysAfter, 1) - 1),
    afterDays: daysAfter,
  };
  const control = controlOf(target, change, input.machines);
  const t = sideOf([target.id], byMachine, span);
  const c = sideOf(control.ids, byMachine, span);
  const judged = daysAfter >= WAIT && control.ids.length > 0;
  const ratio = judged ? round1((rateOf(t, daysAfter) / rateOf(c, daysAfter)) * 100) / 100 : null;
  return {
    interventionId: change.id,
    machineId: target.id,
    machineCode: target.code,
    changedOn: change.changedOn,
    what: change.what,
    daysAfter,
    target: t,
    control: { ...c, basis: control.basis },
    ratio,
    verdict: daysAfter >= WAIT && control.ids.length === 0 ? 'no-comparison' : verdictOf(ratio),
  };
}

export function changeVerdicts(input: InsightInput): ChangeVerdict[] {
  const machines = byId(input.machines);
  const planMachine = new Map(input.pmPlans.map((p) => [p.id, p.machineId]));
  const byMachine = new Map<string, InsightReport[]>();
  for (const r of input.reports.filter(isFix))
    byMachine.set(r.machineId, [...(byMachine.get(r.machineId) ?? []), r]);
  const out: ChangeVerdict[] = [];
  for (const change of input.interventions) {
    const fromPlan = change.pmPlanId ? planMachine.get(change.pmPlanId) : null;
    const target = machines.get(change.machineId ?? fromPlan ?? '');
    if (!target || dayNumber(change.changedOn) === null || change.changedOn > input.asOf) continue;
    out.push(verdictFor(change, target, input, byMachine));
  }
  return out.sort((a, b) => b.changedOn.localeCompare(a.changedOn));
}
