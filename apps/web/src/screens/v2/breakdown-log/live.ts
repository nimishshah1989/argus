import type { TFunction } from 'i18next';
import { NotComputed } from '../figures/live-error.js';
import { figureOf, pageOf, type Figure, type FiguresPart } from '../printed-page/printed.js';
import { logModel } from './adapter.js';
import { ALL_GROUPS, type LogModel, type LogQuery } from './model.js';
import { cutPage, everyMatch, NO_DETAIL, type LogDetail, type PrintedLog } from './serve.js';

const KEY = 'breakdown-log';

/** The engine's printed log in a figures reply; null when it has none. */
export function printedLog(reply: FiguresPart, t: TFunction): PrintedLog | null {
  const figure = figureOf(reply, KEY);
  const table = pageOf(figure, t)?.tables[0];
  if (figure === undefined || table === undefined || table.rows.length === 0) return null;
  const extra = extraOf(figure);
  return {
    header: table.header,
    rows: table.rows,
    ticketIds: table.rowTicketIds ?? [],
    rowCount: table.rowCount,
    ...extra,
  };
}

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null;
const text = (value: unknown): string => (typeof value === 'string' ? value : '');
const severityOf = (value: unknown): LogDetail['severity'] =>
  value === 'long' || value === 'watch' ? value : '';

/** What the engine sent beside the page: each row's detail and the code list; none of it when a saved copy predates it. */
function extraOf(figure: Figure): Pick<PrintedLog, 'detail' | 'codes'> {
  const extra = isObject(figure.value) && isObject(figure.value.extra) ? figure.value.extra : {};
  const rows: unknown[] = Array.isArray(extra.rows) ? extra.rows : [];
  const codes: unknown[] = Array.isArray(extra.codes) ? extra.codes : [];
  return {
    detail: rows.map((row) =>
      isObject(row)
        ? {
            supportedBy: text(row.supportedBy),
            type: text(row.type),
            severity: severityOf(row.severity),
            recordedHours: typeof row.recordedHours === 'number' ? row.recordedHours : 0,
            noDt: row.noDt === true,
            ...(text(row.group) === '' ? {} : { group: text(row.group) }),
          }
        : NO_DETAIL,
    ),
    codes: codes.flatMap((entry) =>
      isObject(entry) && text(entry.code) !== '' && text(entry.label) !== ''
        ? [{ code: text(entry.code), label: text(entry.label) }]
        : [],
    ),
  };
}

type OtherLog = {
  groups: string[];
  rows: string[][];
  rowTicketIds: string[];
  group: string[];
  detail: unknown[];
};

const strings = (value: unknown): string[] =>
  Array.isArray(value) ? value.map((v) => (typeof v === 'string' ? v : '')) : [];

/** The engine's log of the other machine categories (ADR 0213), when it sent one. */
function otherOf(reply: FiguresPart): OtherLog | null {
  const figure = figureOf(reply, KEY);
  const extra =
    figure && isObject(figure.value) && isObject(figure.value.extra) ? figure.value.extra : {};
  const other = extra.other;
  if (!isObject(other) || !Array.isArray(other.rows)) return null;
  return {
    groups: strings(other.groups),
    rows: other.rows.map(strings),
    rowTicketIds: strings(other.rowTicketIds),
    group: strings(other.group),
    detail: Array.isArray(other.detail) ? other.detail : [],
  };
}

/** The other machine categories with breakdowns, in the engine's order; empty when there are none. */
export const otherGroups = (reply: FiguresPart): string[] => otherOf(reply)?.groups ?? [];

const CNC = 'CNC';

/** A production-log row's machine type; a saved copy from before the engine sent it reads as CNC, as it always did. */
const typeOf = (log: PrintedLog, at: number): string => log.detail[at]?.group || CNC;

/** The rows of `log` at the places `at`, in that order, with their tickets and detail. */
function pick(log: PrintedLog, at: readonly number[]): PrintedLog {
  return {
    ...log,
    rows: at.map((i) => log.rows[i]!),
    ticketIds: at.map((i) => log.ticketIds[i] ?? ''),
    // Every row kept: the engine's own count stands (it may have printed only the newest).
    rowCount: at.length === log.rows.length ? log.rowCount : at.length,
    detail: at.map((i) => log.detail[i] ?? NO_DETAIL),
  };
}

/** One log after another, in the same columns: the app's newer breakdowns of a type come before its old log rows. */
function joined(first: PrintedLog, then: PrintedLog): PrintedLog {
  return {
    ...then,
    rows: [...first.rows, ...then.rows],
    ticketIds: [...first.ticketIds, ...then.ticketIds],
    rowCount: first.rowCount + then.rowCount,
    detail: [...first.detail, ...then.detail],
  };
}

/** The other categories' own log (ADR 0213), shaped like the production log, keeping only `keep`'s groups. */
function otherRows(
  other: OtherLog | null,
  codes: PrintedLog['codes'],
  header: string[],
  keep: (group: string) => boolean,
): PrintedLog {
  const at = other ? other.group.flatMap((group, i) => (keep(group) ? [i] : [])) : [];
  const shaped = extraOf({ value: { extra: { rows: other?.detail ?? [] } } } as unknown as Figure);
  return {
    header,
    rows: at.map((i) => other!.rows[i]!),
    ticketIds: at.map((i) => other!.rowTicketIds[i] ?? ''),
    rowCount: at.length,
    detail: at.map((i) => ({ ...(shaped.detail[i] ?? NO_DETAIL), group: other!.group[i]! })),
    codes,
  };
}

/**
 * The log the query asks for, one machine type at a time or all of them (Bhaven's review row 57, his video of 30 Dec):
 * CNC is the production log's rows on CNC machines; another type is the app's breakdowns on those machines and the
 * production log's old rows on them (a band saw, a stabiliser), which the old log kept beside the CNC ones; All is
 * every row. Each row is in exactly one type, so the types add up to All. Null when that log has no row.
 */
export function logOf(
  reply: FiguresPart,
  query: Pick<LogQuery, 'group'>,
  t: TFunction,
): PrintedLog | null {
  const cnc = printedLog(reply, t);
  if (cnc === null) return null;
  const want = query.group ?? CNC;
  const all = want === ALL_GROUPS;
  const mine = pick(
    cnc,
    cnc.rows.flatMap((_, i) => (all || typeOf(cnc, i) === want ? [i] : [])),
  );
  const others = otherRows(otherOf(reply), cnc.codes, cnc.header, (group) => all || group === want);
  const log = all ? joined(mine, others) : want === CNC ? mine : joined(others, mine);
  return log.rows.length === 0 ? null : log;
}

/**
 * How many rows each machine type holds in the whole log, by the choice's key: '' for CNC, '*' for all of them, a
 * type's own name for the rest. The types add up to All.
 */
export function typeCounts(reply: FiguresPart, t: TFunction): Record<string, number> {
  const cnc = printedLog(reply, t);
  if (cnc === null) return {};
  const counts: Record<string, number> = { '': 0 };
  const add = (type: string) => {
    const key = type === CNC ? '' : type;
    counts[key] = (counts[key] ?? 0) + 1;
  };
  cnc.rows.forEach((_, i) => add(typeOf(cnc, i)));
  otherOf(reply)?.group.forEach(add);
  counts[ALL_GROUPS] = Object.values(counts).reduce((sum, n) => sum + n, 0);
  return counts;
}

/** The machine types other than CNC the log holds rows of: the other categories' own and the old log's. */
export function typesInLog(reply: FiguresPart, t: TFunction): string[] {
  return Object.keys(typeCounts(reply, t)).filter((key) => key !== '' && key !== ALL_GROUPS);
}

/**
 * The Breakdown Log for one query, from the figures reply: the one page the query asks for (`cutPage`, until a server
 * endpoint serves pages) through the adapter. Null when the log is empty or not computed.
 */
export function logFromFigures(reply: FiguresPart, query: LogQuery, t: TFunction): LogModel | null {
  const log = logOf(reply, query, t);
  const model = log === null ? null : logModel(cutPage(log, query), query, reply.asOf, t);
  return model === null ? null : { ...model, groups: otherGroups(reply) };
}

/** The whole narrowed log in the order asked, for the export: the engine's header and every row that matches. */
export function everyMatchOf(
  reply: FiguresPart,
  query: LogQuery,
  t: TFunction,
): { header: string[]; rows: string[][] } {
  const log = logOf(reply, query, t);
  return log === null
    ? { header: [], rows: [] }
    : { header: [...log.header, t('v2p.bl.supportedBy')], rows: everyMatch(log, query) };
}

/**
 * What the screen is asked for: the page `logFromFigures` cuts, except that a log the engine has not computed says so
 * (`NotComputed`, "Not computed yet") and is never read as an empty plant.
 */
export function liveLog(reply: FiguresPart, query: LogQuery, t: TFunction): LogModel | null {
  if (figureOf(reply, KEY)?.status !== 'ready') throw new NotComputed();
  return logFromFigures(reply, query, t);
}
