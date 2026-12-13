import type { BarSpec } from '../../../ui/chart/chart-spec.js';
import type { ChartSpec } from '../../../ui/chart/use-chart.js';
import type { FixCardView } from '../../../ui/v2/fix-first.js';
import type { TableWords } from '../../../ui/v2/data-table.js';
import type { FigureData } from '../../../ui/v2/figure-tile.js';
import type { VerdictData } from '../../../ui/v2/verdict.js';
import type { PrintedTable } from '../printed-page/table.js';
import type { CostliestModel } from '../dashboard/model.js';
import type { ProblemFixWords } from './fix-first.js';

/** A chart the engine sent, with the two lines the screen says about it. */
export type ProblemChart = { id: string; spec: ChartSpec; sub: string; aria: string };

export type ProblemAnalysisWords = {
  why: string;
  all: string;
  /** The header over the platform's Accept and remove buttons, which it printed without one. */
  accept: string;
  remove: string;
  editorTitle: string;
  /** `{label}`, `{value}`, `{sub}`: the figure the page opens on, as one quiet line. */
  context: string;
  /** The row of four figures that answer "what if the top problem were cut". */
  whatIf: string;
  /** The bar row that stands for every group the chart does not draw. */
  rest: string;
  table: TableWords;
  /** `{n}`: how many bars or bubbles the chart draws. */
  charts: { bar: { sub: string; aria: string }; scatter: { sub: string; aria: string } };
  /** `{studied}` and `{top}`: the verdict. */
  headline: string;
  /** Said when the engine printed too few figures to name the top problem. */
  noFigures: string;
  /** `{date}`: the line under the page. */
  source: string;
  /** Said above the group list: it is read-only until editing the groups is built. */
  editorReadOnly: string;
  /** Layer 2 (ADR 0072): the Fix-first cards. */
  fix: ProblemFixWords;
  /** Layer 3: the one chart's switches, and the words of the count view the groups table feeds. */
  explore: {
    label: string;
    hours: string;
    count: string;
    quadrant: string;
    countTitle: string;
    countSub: string;
    /** `{n}`: how many bars. */
    countAria: string;
  };
  /** Layer 4: the closed fold that holds every table and figure of the old page. */
  allNumbers: string;
  /** `{label}`, `{value}`, `{sub}`: the quick-stops figure, as the line "not worth chasing first". */
  notFirst: string;
  /** `{unplaced}`, `{words}`: the note that the cleaning tables moved to the Data checklist (ADR 0072 decision 7). */
  moved: string;
  movedLink: string;
};

/** Everything Problem Analysis prints: the engine's page, whole, in the reader's words, ready to print. */
export type ProblemAnalysisModel = {
  verdict: VerdictData;
  /** The four figures of the page, then the four of the what-if. */
  studied: FigureData[];
  whatIf: FigureData[];
  charts: ProblemChart[];
  /** At most three cards from `fixFirstBreaches` over the problem groups; none when no group breaches. */
  fixFirst: FixCardView[];
  /** The chart's "Count" switch: breakdowns per group, from the groups table; null without one. */
  countChart: BarSpec | null;
  /** The quick-stops figure as one quiet line under the chart; null when the engine printed none. */
  notFirst: string | null;
  groups: PrintedTable | null;
  families: PrintedTable | null;
  repeats: PrintedTable | null;
  /**
   * The cleaning tables (unplaced entries, unrecognised words, the keyword list). Kept in the model and the Excel
   * download; ADR 0072 decision 7 prints them on the Data checklist (`cleanup.ts`), not on this page.
   */
  unplaced: PrintedTable | null;
  unrecognised: PrintedTable | null;
  editor: PrintedTable | null;
  /**
   * The Dashboard's "Problems costing the most downtime" (ranked bars, the engine's total and its change against 30
   * days earlier, the drill), moved here from Today (ADR 0078); absent when not read.
   */
  costliest?: CostliestModel;
  source: string;
  words: ProblemAnalysisWords;
};
