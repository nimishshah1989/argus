import type { FitBlock, ReliabilityValue } from '../analytics/reliability.js';
import { round1 } from './common.js';
import type { InsightPmPlan } from './types.js';

/**
 * Insight 5, plain advice from the reliability fit. It reads the machine page's own fit (ticket 67's `reliability`
 * figure), never a second model, and turns the Weibull shape into one sentence a maintenance head can act on:
 *
 * - shape below 0.9: failures come soon after a repair (early life). More PM will not help; check how the last fixes
 *   and the parts were done.
 * - 0.9 to 1.3: failures come at random, whatever the machine's age since the last repair. Fixed-interval PM will
 *   not prevent them; condition checks, spares on the shelf and a fast response will.
 * - above 1.3: the machine wears out. Fixed-interval PM helps; the suggested interval is the time by which one in ten
 *   repairs would already have failed again (the B10 life), in calendar days at the plant's production hours.
 *
 * The bands are a judgement call, written down here so they can be argued with: a shape near 1 is not clearly
 * either, so the middle band is wide.
 */
export type Pattern = 'early-life' | 'random' | 'wear-out';

export interface ReliabilityAdvice {
  machineId: string;
  pattern: Pattern;
  shape: number;
  /** Mean time between failures in calendar days. */
  meanDays: number;
  /** The B10 life in calendar days; set for wear-out only. */
  suggestedPmDays: number | null;
  /** The machine's shortest active PM plan interval, when it has one. */
  currentPmDays: number | null;
  /** The fit is the category's pool, not the machine's own history. */
  fromCategory: boolean;
  trend: 'improving' | 'worsening' | 'no_clear_trend';
  sentence: string;
}

const EARLY = 0.9;
const WEAR = 1.3;
const B10 = 0.1;

export function patternOf(shape: number): Pattern {
  if (shape < EARLY) return 'early-life';
  return shape <= WEAR ? 'random' : 'wear-out';
}

/** The time by which a share `p` of repairs has failed again: scale × (−ln(1 − p))^(1/shape). */
export const lifeAt = (shape: number, scale: number, p: number): number =>
  scale * Math.pow(-Math.log(1 - p), 1 / shape);

function sentenceOf(advice: Omit<ReliabilityAdvice, 'sentence'>): string {
  const days = Math.round(advice.meanDays);
  const base =
    advice.pattern === 'early-life'
      ? `Breaks down soon after repairs (about every ${days} days on average). More PM will not help: check how the last fixes and parts were done.`
      : advice.pattern === 'random'
        ? `Breaks down at random, about every ${days} days. Fixed-interval PM will not prevent it: keep its spares ready and check its condition instead.`
        : `Wears out: about every ${days} days on average. PM every ${Math.max(1, Math.floor(advice.suggestedPmDays!))} days would catch most of it`;
  if (advice.pattern !== 'wear-out') return base;
  const current = advice.currentPmDays;
  if (current === null) return `${base}; it has no PM plan today.`;
  return current > advice.suggestedPmDays! * 1.25
    ? `${base}; its PM plan is every ${current} days.`
    : `${base}, which its current plan (every ${current} days) already does.`;
}

export function adviceFor(
  machineId: string,
  fit: FitBlock,
  hoursPerDay: number,
  plans: readonly InsightPmPlan[],
): ReliabilityAdvice | null {
  if (fit.status !== 'fitted' || hoursPerDay <= 0) return null;
  const pattern = patternOf(fit.shape);
  const intervals = plans
    .filter((p) => p.active && p.machineId === machineId && p.intervalDays !== null)
    .map((p) => p.intervalDays!);
  const partial = {
    machineId,
    pattern,
    shape: round1(fit.shape * 10) / 10,
    meanDays: round1(fit.meanHours / hoursPerDay),
    suggestedPmDays:
      pattern === 'wear-out' ? round1(lifeAt(fit.shape, fit.scale, B10) / hoursPerDay) : null,
    currentPmDays: intervals.length > 0 ? Math.min(...intervals) : null,
    fromCategory: fit.basis === 'category',
    trend: fit.trend.label,
  };
  return { ...partial, sentence: sentenceOf(partial) };
}

/** The advice for every machine the reliability figure fitted, keyed by machine id. */
export function reliabilityAdvice(
  value: ReliabilityValue,
  hoursPerDay: number,
  plans: readonly InsightPmPlan[],
): Record<string, ReliabilityAdvice> {
  const out: Record<string, ReliabilityAdvice> = {};
  for (const [machineId, machine] of Object.entries(value.machines)) {
    const advice = adviceFor(machineId, machine.fit, hoursPerDay, plans);
    if (advice) out[machineId] = advice;
  }
  return out;
}
