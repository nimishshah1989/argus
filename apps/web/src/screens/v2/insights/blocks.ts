import type { Insights } from '@uptimo/domain/insights';
import type { Translate } from '../figures/read.js';
import { PAGE_INSIGHTS, type InsightBlock, type InsightKey, type InsightPage } from './block.js';
import {
  downtimeSplitBlock,
  failureModesBlock,
  firstFixBlock,
  handoverBlock,
  responseHoursBlock,
  waitsBlock,
} from './breakdowns.js';
import {
  changesBlock,
  coverClaimsBlock,
  pmDriftBlock,
  reliabilityBlock,
  type CodeOf,
} from './machines.js';
import { coverageBlock, dataHealthBlock, pmEffectBlock } from './team.js';

const BUILD: Record<InsightKey, (r: Insights, codeOf: CodeOf, t: Translate) => InsightBlock> = {
  'downtime-split': (r, _, t) => downtimeSplitBlock(r.downtimeSplit, t),
  waits: (r, _, t) => waitsBlock(r.waits, t),
  'first-fix': (r, _, t) => firstFixBlock(r.firstFix, t),
  'response-hours': (r, _, t) => responseHoursBlock(r.responseHours, t),
  'reliability-advice': (r, codeOf, t) => reliabilityBlock(r.reliabilityAdvice, codeOf, t),
  coverage: (r, _, t) => coverageBlock(r.coverage, t),
  'pm-effect': (r, _, t) => pmEffectBlock(r.pmEffect, t),
  'failure-modes': (r, _, t) => failureModesBlock(r.failureModes, t),
  'pm-drift': (r, _, t) => pmDriftBlock(r.pmDrift, t),
  changes: (r, _, t) => changesBlock(r.changes, t),
  'cover-claims': (r, _, t) => coverClaimsBlock(r.coverClaims, t),
  handover: (r, _, t) => handoverBlock(r.handover, t),
  'data-health': (r, _, t) => dataHealthBlock(r.dataHealth, t),
};

/** One question page's insight blocks, in the order ADR 0077 places them. */
export function blocksFor(
  page: InsightPage,
  reply: Insights,
  codeOf: CodeOf,
  t: Translate,
): InsightBlock[] {
  return PAGE_INSIGHTS[page].map((key) => BUILD[key](reply, codeOf, t));
}

export { PAGE_INSIGHTS, type InsightBlock, type InsightPage, type CodeOf };
