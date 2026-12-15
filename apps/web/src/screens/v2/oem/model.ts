import type { TableModel } from '../../../ui/v2/domain/engine-table.js';
import type { KpiData } from '../../../ui/v2/kpi-card.js';
import type { VerdictData } from '../../../ui/v2/verdict.js';
import type { OemCause } from '@uptimo/shared/oem-cause';
import type { CauseBarWords, CauseFact } from './cause-bars.js';

/** The cause picker's words (ADR 0051): the four causes in the reader's words, in the platform's order. */
export type OemDecideWords = {
  title: string;
  sub: string;
  field: string;
  causes: { value: OemCause; label: string }[];
  save: string;
  back: string;
  saved: string;
  refused: string;
};

/** OEM analytics: how the machines under 300 days old have broken down, and whose side each cause is on. */
export type OemModel = {
  verdict: VerdictData;
  kpis: KpiData[];
  /** The young machines, by make and model, the faults that repeat across a model, and every breakdown on a young machine. */
  tables: TableModel[];
  source: string;
  words: { why: string };
  /** Every breakdown's hours, make and model and cause, for the stacked cause bars; absent with nothing to draw. */
  causeBars?: { facts: CauseFact[]; words: CauseBarWords };
  /** Only for a reader who may decide: each breakdown's current cause by ticket id, and the picker's words. */
  decide?: { causes: Record<string, OemCause>; words: OemDecideWords };
};
