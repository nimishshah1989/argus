import type { MixedSpec } from '../../../ui/chart/chart-spec.js';
import type { TableModel } from '../../../ui/v2/domain/engine-table.js';
import type { KpiData } from '../../../ui/v2/kpi-card.js';
import type { Drill } from '../../../ui/v2/drill.js';
import type { VerdictData } from '../../../ui/v2/verdict.js';

/** The age analysis: which age band loses the most hours per machine, band by band. */
export type AgeModel = {
  verdict: VerdictData;
  /** One card per age band: the average breakdown hours per machine. */
  kpis: KpiData[];
  /** Every band: its hours, its machines and breakdowns, its average and how it was worked out. */
  bands: TableModel;
  /** "See the machines": every machine the bands were worked out from (no band card counts all of them). */
  drill?: Drill;
  /** Bhavin's age combo: each band's hours as bars, the average per machine as a line on its own axis. */
  chart?: { spec: MixedSpec; sub: string; aria: string };
  source: string;
  words: { why: string };
};
