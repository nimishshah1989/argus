import type { ActionCenterBoardReply } from '@uptimo/shared';
import type { FiguresReply } from '@uptimo/shared/analytics';
import type { InboxItem } from '@uptimo/shared/issues-first';
import type { FocusNote } from '@uptimo/shared/team-focus-notes';
import type { Ticket } from '../../../api.js';
import type { ChartSpec } from '../../../ui/chart/use-chart.js';
import type { TableModel } from '../../../ui/v2/domain/engine-table.js';
import type { Strip } from '../../../ui/v2/action-strip.js';
import type { BannerTone } from '../../../ui/v2/banner.js';
import type { BubbleDot, BubbleWords } from '../../../ui/v2/bubble-plot.js';
import type { Drill } from '../../../ui/v2/drill.js';
import type { CardSection } from './cards.js';
import type { Point } from '../../../ui/v2/points.js';
import type { EntityChipProps } from '../../../ui/v2/entity-chip.js';
import type { TakeawayData } from '../../../ui/v2/takeaway.js';
import type { VerdictData } from '../../../ui/v2/verdict.js';

/**
 * Everything the Dashboard prints, built from the engine's reply and the desk's open tickets by `adapter.ts`. Every
 * figure arrives as the engine printed it and every word in the reader's language; the screen only arranges them.
 * There is no money anywhere in it: Today never showed any, so there is nothing to withhold from a role.
 */
export type DashboardModel = {
  verdict: VerdictData;
  /**
   * Today's one action inbox (ADR 0072 decision 3): the Action Center's nudges and Team Focus' actions, every status,
   * in Today's order (`inboxOf` in `inbox.ts`). The page adds any extra items (the server's inbox) at render.
   */
  inbox: InboxItem[];
  /** "Down right now" beside the inbox (wireframe S01); null when the open tickets could not be read. */
  down: DownModel | null;
  /** "Team load" beside the inbox (ADR 0072 decision 3); null when the Team Focus figure is not computed. */
  teamLoad: TeamLoadModel | null;
  /** What needs a person now, from the open tickets: a table, or the honest line that it could not be read. */
  needs: NeedsModel;
  /** The Action Center's open high and medium nudges, with the way in; none when no nudge is open. */
  actionCenter: BannerModel | null;
  /** This month's Team Focus actions still open, and the top one, with the way in; none when none is open. */
  teamFocus: BannerModel | null;
  /**
   * The counts on Today's top cards (Bhaven's review row 5): the Action Center's open nudges and this month's open Team
   * Focus actions; null when it could not be read. The upcoming PM count is read by the page itself.
   */
  counts: { actionCenter: number | null; teamFocus: number | null };
  /** The page's action strips (the kit drops the empty ones). */
  strips: Strip[];
  /**
   * The headline group of cards ("Breakdown overview"), its first card the lead figure. The other two groups, the
   * costliest problems, the machines failing faster, the pictures and the machines table moved to their question
   * pages (ADR 0078, `MovedModel`).
   */
  sections: CardSection[];
  /** Where the figures came from and the day they are for. */
  source: string;
  words: { why: string };
};

/**
 * What sat in Today's closed "All the numbers", each part now on the question page it answers (ADR 0078): Where the
 * time goes on the Breakdown explorer; Machine data, the machines failing faster, the two pictures and the machines
 * table on the Machines register; the costliest problems on Problem Analysis. Built by `movedModel` in `moved.ts`.
 */
export type MovedModel = {
  /** Where the time goes: six cards; null when the engine sent none of them. */
  time: CardSection | null;
  /** Machine data: six counts of machines, each opening its register; null when the engine sent none of them. */
  fleet: CardSection | null;
  costliest: CostliestModel | null;
  /** Machines the engine's own trend test calls worse than before; none when the figure is not computed. */
  warning: WarningModel | null;
  /** The bubble chart and the expansion timeline, each with the rows it was drawn from. */
  charts: ChartModel[];
  /** Every machine on the bubble chart, worst first. */
  machines: TableModel | null;
};

/** The Machines register's share of what moved: everything plant-wide about the machines. */
export type PlantWideModel = Pick<MovedModel, 'fleet' | 'warning' | 'charts' | 'machines'>;

/** The machines stopped on an open breakdown, longest down first: at most five rows, then "and N more". */
export type DownModel = {
  title: string;
  sub: string;
  count: number;
  rows: { id: string; machine: Point; cell: string; hours: string; href: string; open: string }[];
  more: string | null;
};

/** Who carries the month's open Team Focus actions, the ones nobody owns, and the way to Team Focus. */
export type TeamLoadModel = {
  title: string;
  takeaway: TakeawayData | null;
  people: { chip: EntityChipProps; text: string }[];
  unowned: string | null;
  link: { label: string; href: string };
};

/** A banner across the page: what it says, how loud (a tone and its word) and where it goes. */
export type BannerModel = {
  title: string;
  text: string;
  open: string;
  href: string;
  tone: BannerTone;
  /** The tone in words, so the colour never stands alone; null for a quiet banner. */
  tag: string | null;
};

/** The age bands of Bhavin's bubble filter: 0-5, 5-10, 10-15, 15-20, 20 and over, and no known age. */
export type AgeBand = '0' | '1' | '2' | '3' | '4' | 'u';

/** One machine on the bubble chart, with what its filters read: the machine's type, its cell today and its age band. */
export type BubbleMachine = BubbleDot & {
  category: string | null;
  cell: string | null;
  band: AgeBand;
};

/** The bubble chart as it is explored: every machine and the words of its controls. A bubble wears its machine type's colour, as the code chips do. */
export type BubbleModel = {
  dots: BubbleMachine[];
  words: BubbleWords & {
    all: string;
    cell: string;
    category: string;
    age: string;
    resetFilters: string;
    /** `{n}` machines shown. */
    shown: string;
    bands: { key: AgeBand; label: string }[];
  };
};

/** A picture, or the line that stands where it would be (not computed yet, or nothing recorded). */
export type ChartModel = { id: string; title: string } & (
  | { spec: ChartSpec; sub: string; aria: string; drill?: Drill }
  | { bubble: BubbleModel; sub: string; aria: string; drill?: Drill }
  | { note: string }
);

export type NeedsModel =
  | {
      state: 'ready';
      title: string;
      counts: string;
      empty: string;
      /** Null when nothing needs a person. */
      table: TableModel | null;
    }
  | { state: 'unavailable'; title: string; text: string };

export type CostliestModel = {
  title: string;
  /** The engine's total, as a sentence. */
  sub: string;
  empty: string;
  table: TableModel | null;
  drill?: Drill;
  /** The way to the full analysis of these problems; null on the page it would open (Problem Analysis itself). */
  link: { href: string; label: string } | null;
};

export type WarningModel = {
  title: string;
  sub: string;
  /** A sentence that names the machines as chips. */
  headline: Point;
  /** The machines past the ones the headline names, behind "and N more"; none when the headline names them all. */
  more: { label: string; rest: Point } | null;
  why: Point[];
  whyLabel: string;
};

/** A machine of the plant's own list: the id a ticket carries, the code the plant reads, its type and its cell today. */
export type PlantMachine = {
  id: string;
  code: string;
  category: string | null;
  cell?: string | null;
};

/** What the Dashboard is built from. `open` and `board` are null when their reads failed; `prior` is the reply 30 days earlier. */
export type DashboardFacts = {
  reply: FiguresReply;
  prior?: FiguresReply;
  open: { tickets: readonly Ticket[]; now: string } | null;
  board: ActionCenterBoardReply | null;
  /** The month's saved Team Focus notes by action key; null when the read failed (Team Focus items and the load card wait); absent when there is no month (every action reads as open). */
  notes?: Readonly<Record<string, FocusNote>> | null;
  machines: readonly PlantMachine[];
};
