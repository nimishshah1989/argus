import type { ReliabilityValue } from '../analytics/reliability.js';
import { changeVerdicts, type ChangeVerdict } from './change-verdict.js';
import { coverClaims, type CoverClaims } from './cover-claims.js';
import { coverage, type Coverage } from './coverage.js';
import { dataHealth, type DataHealth } from './data-health.js';
import {
  downtimeSplit,
  handoverCost,
  type DowntimeSplit,
  type HandoverCost,
} from './downtime-split.js';
import { failureModes, type FailureModes } from './failure-modes.js';
import { firstFix, type FirstFix } from './first-fix.js';
import { inboxItems } from './inbox.js';
import { pmDrift, type PmDrift } from './pm-drift.js';
import { pmEffect, type PmEffect } from './pm-effect.js';
import { reliabilityAdvice, type ReliabilityAdvice } from './reliability-advice.js';
import { responseHours, type ResponseHours } from './response-hours.js';
import type { InboxItem, InsightInput } from './types.js';
import { waitsInsight, type WaitsInsight } from './waits.js';

/**
 * The insight layer (docs/plan/insights.md): thirteen read-only computations over data the live app records and no
 * registered figure reads. It is a subpath of the domain package (`@uptimo/domain/insights`) rather than part of
 * the `FIGURES` registry, so it adds nothing to the figure contract the existing screens and their tests pin.
 */
export interface Insights {
  asOf: string;
  downtimeSplit: DowntimeSplit;
  waits: WaitsInsight;
  firstFix: FirstFix;
  responseHours: ResponseHours;
  reliabilityAdvice: Record<string, ReliabilityAdvice>;
  coverage: Coverage;
  pmEffect: PmEffect;
  failureModes: FailureModes;
  pmDrift: PmDrift;
  changes: ChangeVerdict[];
  coverClaims: CoverClaims;
  handover: HandoverCost;
  dataHealth: DataHealth;
  inbox: InboxItem[];
}

export interface ReliabilityInput {
  /** The machine page's reliability figure value, from the served run; null when the run has none. */
  value: ReliabilityValue | null;
  /** Production hours per calendar day: the profile's hours a day × working days a year ÷ 365. */
  hoursPerDay: number;
}

export function insights(input: InsightInput, reliability: ReliabilityInput): Insights {
  const waits = waitsInsight(input);
  const fix = firstFix(input);
  const cover = coverage(input);
  const claims = coverClaims(input);
  const drift = pmDrift(input);
  const health = dataHealth(input);
  return {
    asOf: input.asOf,
    downtimeSplit: downtimeSplit(input),
    waits,
    firstFix: fix,
    responseHours: responseHours(input),
    reliabilityAdvice: reliability.value
      ? reliabilityAdvice(reliability.value, reliability.hoursPerDay, input.pmPlans)
      : {},
    coverage: cover,
    pmEffect: pmEffect(input),
    failureModes: failureModes(input),
    pmDrift: drift,
    changes: changeVerdicts(input),
    coverClaims: claims,
    handover: handoverCost(input),
    dataHealth: health,
    inbox: inboxItems({ firstFix: fix, waits, coverage: cover, claims, drift, health }, input),
  };
}

export * from './types.js';
export type {
  ChangeVerdict,
  CoverClaims,
  Coverage,
  DataHealth,
  DowntimeSplit,
  FailureModes,
  FirstFix,
  HandoverCost,
  PmDrift,
  PmEffect,
  ReliabilityAdvice,
  ResponseHours,
  WaitsInsight,
};
export { splitOf, SPLIT_PARTS } from './downtime-split.js';
export { patternOf, lifeAt } from './reliability-advice.js';
