import { addDays } from '@uptimo/shared';
import { PM_SECTIONS, type PmRow, type PmSection } from './model.js';

/**
 * The PM tab as a flow board (Nimish, 23 Dec: "convert each job into a card, like a CRM workflow"): the tab's rows,
 * which already carry their one step and lateness (`pmTabOf`), sorted into the columns a PM walks through left to
 * right, a row of due-day counts that filter the first three columns, and the PMs due soon that production has not
 * agreed yet. Pure: the server's `today` comes in.
 */
export const BOARD_COLUMNS = [
  'waiting',
  'approved',
  'scheduled',
  'working',
  'signoff',
  'done',
] as const;
export type BoardColumn = (typeof BOARD_COLUMNS)[number];

/** The columns a PM sits in before its work starts: the due-day counts are of these, and filter only these. */
export const PLANNING: readonly BoardColumn[] = ['waiting', 'approved', 'scheduled'];

/** The due-day counts, each a filter. `all` is overdue plus the next `HORIZON` days, the board's default. */
export const WINDOWS = ['all', 'overdue', 'today', 'tomorrow', 'week', 'fortnight'] as const;
export type BoardWindow = (typeof WINDOWS)[number];

/** How far ahead the board looks: 15 days, today included. Later dates stay on the PM dates page. */
export const HORIZON = 15;
/** "Due soon" for production's agreement: the next 7 days, today included, and every overdue one. */
export const SOON = 7;
/** Cards a column shows before "Show more". */
export const COLUMN_CAP = 8;

export interface BoardCard extends PmRow {
  column: BoardColumn;
}

export interface Board {
  columns: Record<BoardColumn, BoardCard[]>;
  /** How many not-started PMs each window holds; the same cards the window shows. */
  counts: Record<BoardWindow, number>;
  /** Not agreed by production and due within `SOON` days or overdue, soonest first. */
  unapproved: BoardCard[];
  /** Not-started PMs planned after the horizon: on the PM dates page, not on the board. */
  later: number;
  /** The first day after the horizon. */
  laterFrom: string;
}

/** A done PM whose report still lacks a signature (the server marks it; absent means signed or not asked). */
const signoffPending = (row: PmRow): boolean =>
  (row.item as { signoffPending?: boolean }).signoffPending === true;

function columnOf(section: PmSection, row: PmRow): BoardColumn | null {
  switch (row.item.stage) {
    case 'proposed':
    case 'notified':
      return 'waiting';
    case 'confirmed':
      return 'approved';
    case 'locked':
    case 'assigned':
      return 'scheduled';
    case 'in_progress':
      // The tab's own rule says whether the job is under way or only raised (no one pressed Start work yet).
      return section === 'working' ? 'working' : 'scheduled';
    case 'done':
      return signoffPending(row) ? 'signoff' : 'done';
    default:
      return null;
  }
}

/** Whether a not-started PM's planned day falls in the window. */
export function inWindow(window: BoardWindow, plannedOn: string, today: string): boolean {
  const last = (days: number) => addDays(today, days - 1);
  switch (window) {
    case 'all':
      return plannedOn <= last(HORIZON);
    case 'overdue':
      return plannedOn < today;
    case 'today':
      return plannedOn === today;
    case 'tomorrow':
      return plannedOn === addDays(today, 1);
    case 'week':
      return plannedOn >= today && plannedOn <= last(SOON);
    case 'fortnight':
      return plannedOn >= today && plannedOn <= last(HORIZON);
  }
}

const emptyColumns = (): Record<BoardColumn, BoardCard[]> =>
  Object.fromEntries(BOARD_COLUMNS.map((c) => [c, [] as BoardCard[]])) as Record<
    BoardColumn,
    BoardCard[]
  >;

/** Every card in its column, in the tab's order (soonest first; done newest first), before any window. */
export function cardsOf(sections: Record<PmSection, PmRow[]>): Record<BoardColumn, BoardCard[]> {
  const out = emptyColumns();
  for (const section of PM_SECTIONS)
    for (const row of sections[section]) {
      const column = columnOf(section, row);
      if (column) out[column].push({ ...row, column });
    }
  for (const column of PLANNING)
    out[column].sort(
      (a, b) =>
        a.item.plannedOn.localeCompare(b.item.plannedOn) ||
        a.item.machineCode.localeCompare(b.item.machineCode, 'en', { numeric: true }),
    );
  return out;
}

/** The board for one window: the planning columns filtered by it, the rest whole, and the counts over all windows. */
export function boardOf(
  sections: Record<PmSection, PmRow[]>,
  today: string,
  window: BoardWindow,
): Board {
  const all = cardsOf(sections);
  const planning = PLANNING.flatMap((column) => all[column]);
  const counts = Object.fromEntries(
    WINDOWS.map((w) => [w, planning.filter((c) => inWindow(w, c.item.plannedOn, today)).length]),
  ) as Record<BoardWindow, number>;
  const columns = emptyColumns();
  for (const column of BOARD_COLUMNS)
    columns[column] = PLANNING.includes(column)
      ? all[column].filter((c) => inWindow(window, c.item.plannedOn, today))
      : all[column];
  const soonLast = addDays(today, SOON - 1);
  return {
    columns,
    counts,
    unapproved: all.waiting.filter((c) => c.item.plannedOn <= soonLast),
    later: planning.length - counts.all,
    laterFrom: addDays(today, HORIZON),
  };
}
