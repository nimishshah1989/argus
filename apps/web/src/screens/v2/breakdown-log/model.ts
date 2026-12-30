import type { PagedWords } from '../../../ui/v2/paged-table.js';
import type { EntityChipProps } from '../../../ui/v2/entity-chip.js';
import type { VerdictData } from '../../../ui/v2/verdict.js';

export type LogFilterId = 'date' | 'month' | 'shift' | 'machine' | 'code' | 'person';
export type LogSortKey =
  'srNo' | 'ticket' | 'date' | 'shift' | 'machine' | 'problem' | 'doneBy' | 'hours' | 'code';

/** The log's key for every machine type at once (Bhaven's video, 30 Dec: all together is fine, with a filter). */
export const ALL_GROUPS = '*';

/** What the reader has asked of the log: one page, a search, a sort and six exact filters. The server answers all of it. */
export type LogQuery = {
  page: number;
  query: string;
  sort: { key: LogSortKey; dir: 'asc' | 'desc' } | null;
  filters: Record<LogFilterId, string>;
  /** Breakdowns only, planned work only, or both (absent: both). */
  kind?: LogKind;
  /**
   * A machine type (Bhaven's review row 57, ADR 0213; his video of 30 Dec): Conventional, Utility..., `ALL_GROUPS` for
   * every type; absent: CNC.
   */
  group?: string;
};

/** The log's chips: every entry, only breakdowns, or only planned work (code PM, or a work request's ticket). */
export type LogKind = 'all' | 'stops' | 'planned';

export const EMPTY_QUERY: LogQuery = {
  page: 1,
  query: '',
  sort: null,
  filters: { date: '', month: '', shift: '', machine: '', code: '', person: '' },
};

/** One entry of the log, as the engine printed it. */
export type LogRow = {
  id: string;
  /** The row's own ticket, as the engine printed it beside the row; null when the figure named none. */
  ticketId: string | null;
  srNo: string;
  /** The ticket number; a number the platform never gave a ticket is not printed. */
  ticket: string;
  date: string;
  shift: string;
  machine: EntityChipProps;
  problem: string;
  doneBy: EntityChipProps[];
  /** The platform's own hours: a dash for a NO DT entry, which sorts last whichever way. */
  hours: string;
  /** Only the exceptions are tagged: over 4 hours the entry is a long stop, over 1 hour a stop to watch. */
  severity: 'long' | 'watch' | null;
  code: string;
  /** What the plant's code list says the code means; null when it lists none (a dash, an unlisted code). */
  codeLabel: string | null;
  /** E, M or E/M, when the engine sent the row's type and it adds to the code. */
  type: string;
  /** Who supported the job (Bhavin's 11 Nov detail view), one chip each; empty when nobody did. */
  supportedBy: EntityChipProps[];
  /** The printed date as YYYYMMDD, for the day lines in the table. */
  day?: number;
  /** Planned work (code PM, or a work request's ticket), not a breakdown: drawn apart from the stops. */
  planned?: boolean;
  /** Electrical, mechanical or both, from the row's type (or a code that is itself E or M): the code's colour. */
  family?: 'E' | 'M' | 'EM' | '';
};

export type LogWords = {
  /** The aria label of a row's ticket link, with `{srNo}`. */
  openTicket: string;
  why: string;
  /** `{count}` rows (v1's own words). */
  headline: string;
  /** `{date}`: how far the records run (v1's own words). */
  recordsTo: string;
  /** `{count}`: the whole log, said under the table when a filter narrows it. */
  whole: string;
  intro: string;
  /** `{date}`: the line under the page. */
  source: string;
  table: PagedWords;
  columns: Record<LogSortKey, string>;
  filters: Record<LogFilterId, string>;
  all: string;
  /** What a row's ticket column says for an entry imported from the workbook (it has no ticket number of its own). */
  imported: string;
  /** The tags on the exceptions: a stop of over 4 hours and one of over 1 hour. */
  long: string;
  watch: string;
  /** `{code}` and `{label}`: the Code filter's option and the badge's tooltip. */
  codeOption: string;
  /** The label before who supported a job, and before a job's type (E, M, E/M). */
  supportedBy: string;
  type: string;
  export: string;
  exportError: string;
  nobody: string;
};

/** One page of the log and what it needs to draw its table; never more than 10 rows. */
export type LogModel = {
  /** The other machine categories the plant has breakdowns in, beside CNC (ADR 0213); absent or empty: none. */
  groups?: string[];
  /** Rows per machine type in the whole log, by the choice's key ('' CNC, '*' all): the counts on its tabs. */
  groupCounts?: Record<string, number>;
  verdict: VerdictData;
  rows: LogRow[];
  query: LogQuery;
  /** Rows that match the filters; the pager counts these. */
  matching: number;
  /** The whole log, as the engine counted it. */
  count: number;
  /** The same, in Indian grouping, ready to print. */
  countShown: string;
  /** "showing the newest X of N" when the engine printed fewer entries than it counted; null otherwise. */
  truncated: string | null;
  options: Record<LogFilterId, string[]>;
  /** The plant's code list as `code` to what it means, for the Code filter's option text. */
  codeLabels: Record<string, string>;
  source: string;
  words: LogWords;
};
