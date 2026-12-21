import type { FiguresReply } from '@uptimo/shared/analytics';

/**
 * What the engine sends for Today's drill-downs (Bhaven's review row 18; `today-drills.ts` in the domain): the rows as
 * columns, the split by cell as the Today cards count it, each month's BD % and PM %, the days of the record, the CNC machines and the
 * breakdown-free list. Read defensively: a reply without the figure (an old saved copy) gives null, never a guess.
 */

export type DrillKind =
  'avail' | 'bdpct' | 'downtime' | 'bdcount' | 'daily' | 'permachine' | 'nodt' | 'bdfree';

export const DRILL_KINDS: readonly DrillKind[] = [
  'avail',
  'bdpct',
  'downtime',
  'bdcount',
  'daily',
  'permachine',
  'nodt',
  'bdfree',
];

/** The Today tile each drill-down opens from. */
export const DRILL_OF_TILE: Readonly<Record<string, DrillKind>> = {
  'dashboard.fleet-availability': 'avail',
  'dashboard.plant-bd-pct': 'bdpct',
  'dashboard.total-downtime-hours': 'downtime',
  'dashboard.total-breakdowns': 'bdcount',
  'dashboard.avg-complaints-per-day': 'daily',
  'dashboard.avg-bd-hours-per-day': 'daily',
  'dashboard.avg-bd-hours-per-machine': 'permachine',
  'dashboard.no-downtime-hours': 'nodt',
  'dashboard.breakdown-free': 'bdfree',
};

/** Where every drill-down page lives. */
export const DRILL_ROOT = '/analytics/today/drill/';
export const drillPath = (kind: DrillKind): string => `${DRILL_ROOT}${kind}`;

/** The engine's flag word per row: 1 NO DT, 2 counted, 4 production (`FLAG` in the domain). */
const NO_DT = 1;
const COUNTED = 2;
const PRODUCTION = 4;

export interface Entry {
  date: string;
  machine: string;
  model: string;
  category: string;
  cell: string;
  shift: string;
  problem: string;
  code: string;
  doneBy: string[];
  minutes: number;
  noDowntime: boolean;
  counted: boolean;
  production: boolean;
}

export interface Split {
  machines: number;
  available: number;
  bdHours: number;
  pmHours: number;
}

export interface CellSplit extends Split {
  cell: string;
}

export interface Drills {
  asOf: string;
  entries: Entry[];
  /** The plant line also holds the plant events the Fleet availability card takes off. */
  split: { plant: Split & { eventHours: number }; cells: CellSplit[]; from: string; to: string };
  months: { year: number; months: { month: string; bd: number | null; pm: number | null }[] }[];
  days: { date: string; weekday: string; breakdowns: number; hours: number }[];
  perMachine: {
    average: number;
    rows: {
      machine: string;
      model: string;
      category: string;
      cell: string;
      age: number | null;
      breakdowns: number;
      hours: number;
    }[];
  };
}

export interface FreeRow {
  machine: string;
  category: string;
  cell: string;
  last: string | null;
  since: number | null;
  breakdowns: number;
  clean: boolean;
}

export interface Free {
  gap: number;
  runningClean: number;
  inService: number;
  record: number;
  recordDay: string;
  rows: FreeRow[];
}

type Columns = {
  date: string[];
  machine: string[];
  cell: string[];
  shift: string[];
  problem: string[];
  code: string[];
  doneBy: string[][];
  minutes: number[];
  flags: number[];
  machines: Record<string, { model: string; category: string }>;
};

const valueOf = (reply: Pick<FiguresReply, 'figures'>, key: string): unknown => {
  const figure = reply.figures.find((f) => f.key === key);
  return figure?.status === 'ready' ? figure.value : null;
};

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/** The columns back into rows, each with its machine's model and category. */
export function entriesOf(columns: Columns): Entry[] {
  const text = (list: readonly string[], i: number) => list[i] ?? '';
  return columns.date.map((date, i) => {
    const machine = text(columns.machine, i);
    const flags = columns.flags[i] ?? 0;
    const known = columns.machines[machine];
    return {
      date,
      machine,
      ...(known ? { model: known.model, category: known.category } : { model: '', category: '' }),
      cell: text(columns.cell, i),
      shift: text(columns.shift, i),
      problem: text(columns.problem, i),
      code: text(columns.code, i),
      doneBy: columns.doneBy[i] ?? [],
      minutes: columns.minutes[i] ?? 0,
      noDowntime: (flags & NO_DT) !== 0,
      counted: (flags & COUNTED) !== 0,
      production: (flags & PRODUCTION) !== 0,
    };
  });
}

/** The drill-downs of the reply, or null when it has none. */
export function drillsOf(reply: Pick<FiguresReply, 'figures'>): Drills | null {
  const value = valueOf(reply, 'dashboard.drills');
  if (!isObject(value) || !isObject(value.entries) || !Array.isArray(value.entries.date))
    return null;
  return { ...(value as unknown as Drills), entries: entriesOf(value.entries as Columns) };
}

/** The breakdown-free list of the reply, or null when it has none. */
export function freeOf(reply: Pick<FiguresReply, 'figures'>): Free | null {
  const value = valueOf(reply, 'dashboard.drills-free');
  return isObject(value) && Array.isArray(value.rows) ? (value as unknown as Free) : null;
}
