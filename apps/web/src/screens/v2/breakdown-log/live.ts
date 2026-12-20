import type { TFunction } from 'i18next';
import { NotComputed } from '../figures/live-error.js';
import { figureOf, pageOf, type Figure, type FiguresPart } from '../printed-page/printed.js';
import { logModel } from './adapter.js';
import type { LogModel, LogQuery } from './model.js';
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

/**
 * The log the query asks for: the production (CNC) log, or one other category's own log in the same columns, never
 * the two mixed (Bhaven's review row 57). Null when that log has no row.
 */
export function logOf(
  reply: FiguresPart,
  query: Pick<LogQuery, 'group'>,
  t: TFunction,
): PrintedLog | null {
  const cnc = printedLog(reply, t);
  if (!query.group) return cnc;
  const other = otherOf(reply);
  if (cnc === null || other === null) return null;
  const at = other.group.flatMap((group, i) => (group === query.group ? [i] : []));
  if (at.length === 0) return null;
  const shaped = extraOf({ value: { extra: { rows: other.detail } } } as unknown as Figure);
  return {
    header: cnc.header,
    rows: at.map((i) => other.rows[i]!),
    ticketIds: at.map((i) => other.rowTicketIds[i] ?? ''),
    rowCount: at.length,
    detail: at.map((i) => shaped.detail[i] ?? NO_DETAIL),
    codes: cnc.codes,
  };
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
