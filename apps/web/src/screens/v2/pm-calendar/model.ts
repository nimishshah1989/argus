import type { PmOccurrenceStage } from '@uptimo/shared';
import type { IconName } from '../../../ui/v2/icons.js';
import type { PillTone } from '../../../ui/v2/key-pill.js';
import type { CalendarEvent, CalendarRange } from '../../../ui/v2/domain/calendar-events.js';
import type { TableWords } from '../../../ui/v2/data-table.js';
import type { EntityChipProps } from '../../../ui/v2/entity-chip.js';
import type { Drill } from '../../../ui/v2/drill.js';
import type { FigureData } from '../../../ui/v2/figure-tile.js';
import type { VerdictData } from '../../../ui/v2/verdict.js';

/**
 * What a move names: the ids the server's write takes. They are handles, never printed. A planned PM date moves
 * itself (ADR 0148); an open job no date holds moves its job; a plan's projected next due becomes a proposed date.
 */
export type JobHandle = {
  occurrenceId: string | null;
  machineId: string;
  planId: string | null;
  ticketId: string | null;
};

/** One day, as it prints (`DD-MMM-YYYY`), as the server's `YYYY-MM-DD` and as a number that sorts. */
export type Day = { shown: string; iso: string; value: number };

/** One check on one day, and how many machines have it. */
export type PmCheckRow = {
  id: string;
  day: Day;
  name: string;
  machines: number;
  done?: number;
  notOk?: number;
};

/** One machine's PM, as the engine placed it. Every printed value is the engine's own. */
export type PmJob = {
  id: string;
  machine: EntityChipProps;
  /** The plan's or the open job's own title. */
  title: string;
  planned: Day;
  due: Day;
  tolerance: { shown: string; value: number };
  /** `planned`: still to be done; `open`: a PM job already raised for it. */
  status: 'planned' | 'open';
  /** The planned PM date's stage (ADR 0095), or null for a plan's projection or a job no date holds. */
  stage: PmOccurrenceStage | null;
  statusWord: string;
  /** Where the job stands, as a colour, an icon and a word (Nimish 23 Dec); the chip and the table pill share it. */
  look?: JobLook;
  crowded: boolean;
  /** A started job is not movable, and nobody but a head or an admin may move one. */
  movable: boolean;
  /** The nearest free working day inside its tolerance, when the engine found one. */
  suggested: (Day & { moveLabel: string; text: string }) | null;
  /** Said to a screen reader on the button that opens the keyboard move. */
  moveAria: string;
  handle: JobHandle;
};

export type JobLook = { tone: PillTone; icon: IconName; word: string };

/** The two compliance figures' counts, as pills: a word and the engine's count. */
export type OutcomeCount = { id: string; text: string; tone: 'gain' | 'loss' | 'risk' | 'neutral' };
export type Judged = {
  /** `PM compliance` or `Schedule compliance`. */
  label: string;
  /** `25.0 %`, or a dash when nothing was judged. */
  rate: string;
  counts: OutcomeCount[];
};

export type PmCalendarWords = {
  why: string;
  calendar: { title: string; loading: string; empty: string; today: string };
  legend: {
    label: string;
    planned: string;
    open: string;
    crowded: string;
    /** The colours a chip takes, each with its icon and word, in the order a PM goes through them. */
    looks: { id: string; tone: PillTone; icon: IconName; text: string }[];
  };
  judged: { title: string; sub: string; none: string; noFigure: string };
  spread: TableWords & {
    columns: { machine: string; planned: string; free: string; action: string };
    noFreeDay: string;
  };
  jobs: TableWords & {
    sub: string;
    columns: {
      machine: string;
      job: string;
      planned: string;
      due: string;
      tolerance: string;
      status: string;
      action: string;
    };
    filters: { all: string; crowded: string; open: string; planned: string };
    moveDate: string;
    /** Why a job stays on its day, by stage. */
    fixed: { started: string; done: string; missed: string; other: string };
  };
  checks: TableWords & {
    columns: { day: string; name: string; machines: string; done: string; notOk: string };
  };
  move: {
    /** `{machine}`. */
    title: string;
    /** `{date}`. */
    now: string;
    label: string;
    confirm: string;
    cancel: string;
    saving: string;
    /** Said when a move is sent while no day is typed. */
    needDate: string;
    /** `{machine}` and `{date}`: the line that says where a landed move went. */
    moved: string;
    /** The server's refusal carries its own words; this is for a refusal with none. */
    refused: string;
    /** Said when the connection is down: the same move may be pressed again. */
    offline: string;
  };
};

/** Everything the PM calendar prints, in the reader's words, ready to print, for one stretch of the calendar. */
export type PmCalendarModel = {
  verdict: VerdictData;
  figures: FigureData[];
  judged: Judged[];
  /** The six weeks (or the month, until the grid has said) these jobs are for. */
  range: CalendarRange;
  /** `YYYY-MM`: the month the grid shows, which the keyboard list is for. */
  month: string;
  /** The plant's today, where the grid first opens. */
  today: string;
  events: CalendarEvent[];
  /** Every PM in the range, in day order. */
  jobs: PmJob[];
  /** The ones on a crowded day. */
  spread: PmJob[];
  /** The ones a head can move, in the shown month: the keyboard way to move them. */
  monthJobs: PmJob[];
  /** The shown month's checks (ADR 0278): ticked on the spot, so they are counted per day and never dated or moved. */
  checks?: PmCheckRow[];
  /** True for head and admin only; the server refuses everyone else whatever the screen hides. */
  canMove: boolean;
  /** One line under the calendar's title: how many PM jobs on how many days, and whether a drag works. */
  calendarSub: string;
  /** One line under the spread table's title: how many days hold more than one PM. */
  spreadSub: string;
  /** The rows behind the compliance figure: a control of the page, as v1's "See the rows", only when the engine named rows. */
  drill: Drill | null;
  source: string;
  words: PmCalendarWords;
};

/**
 * What a screen asks the seam for: the grid's range once it has said it, `null` for the plant's own month. `canMove` is
 * the gallery's: the live reader asks the signed-in role instead, so a screen never says who may write.
 */
export type PmCalendarQuery = { range: CalendarRange | null; canMove?: boolean };

/** What a move asks of the server, with the machine's code only for the line that says where it landed. */
export type PmMoveRequest = JobHandle & { machineCode: string; scheduledOn: string };
