import type { CompareBoxData } from '../../../ui/v2/domain/compare-box.js';
import type { TableWords } from '../../../ui/v2/data-table.js';
import type { PrintedTable } from '../../../ui/v2/domain/printed-table.js';
import type { KpiData } from '../../../ui/v2/kpi-card.js';
import type { Point } from '../../../ui/v2/points.js';
import type { Takeaways } from '../../../ui/v2/takeaway.js';
import type { TrendData } from '../../../ui/v2/trend-chart.js';
import type { VerdictData } from '../../../ui/v2/verdict.js';

/** The two machines asked for, by code. */
export type CompareParams = { a: string; b: string };

/** One machine type the picker offers, with its machines' codes (worst health first). */
export type CompareKind = { name: string; codes: string[] };

/**
 * Everything Compare prints, and the contract the API fills: two machines of the same kind, side by side. Every
 * figure and word arrives ready to print. The boxes carry the same figures in the same order, the biggest
 * difference first, so each line meets its twin.
 */
export type CompareModel = {
  verdict: VerdictData;
  /** ADR 0035: `differences` (the worse machine's hours by cause) and `trend` (the pair's 12-week hours). */
  takeaways?: Takeaways;
  /** The two chosen, and every machine that can be chosen. */
  pick: { a: string; b: string; options: { key: string; label: string }[] };
  /** Two to four key figures: how far apart the pair is. */
  kpis: KpiData[];
  boxes: [CompareBoxData, CompareBoxData];
  /** What differs underneath the figures, ending in the one action that closes the gap. */
  differences: { title: string; points: Point[]; action: string; doneText: string; done: boolean };
  trend: TrendData;
  /**
   * v1's six tables, whole (ticket 586, ADR 0021 §3): scorecard, health checkup with the category average, specifications,
   * each machine's longest breakdowns, by shift — drawn under the weekly chart, each sortable and searchable. The live
   * model always has them; the gallery fixture has none.
   */
  tables?: {
    items: PrintedTable[];
    words: TableWords;
    /** Which period the tables count against the cards' (this year so far against every year of records). */
    note?: string;
  };
  /** Where the figures came from and how fresh they are (DD-MMM-YYYY, IST). */
  source: string;
  words: CompareWords;
  /** The server answered before its newest load landed (ADR 0271): the page reads again in a moment. */
  stale?: boolean;
};

export type CompareWords = {
  why: string;
  pickA: string;
  pickB: string;
};

/** What the reader asks for; nothing goes to the network in the gallery. */
export type CompareActions = {
  onPick?: (pair: CompareParams) => void;
  onAddFocus?: () => void;
};
