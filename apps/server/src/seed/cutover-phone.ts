import {
  CLOSE_INTO_SHIFT_MIN,
  NO_PROBLEM_TEXT,
  OBSERVED_BY,
  PLANT_OFFSET,
  SHIFT_START,
  SUBMITTER_FALLBACK,
  addMinutes,
  normalizeKey,
  stateFor,
  type SyntheticExport,
} from './breakdown-log-export.js';
import { isoDate, type LogRow } from './cutover-sheets.js';

/**
 * The Breakdown Log's phone rows as closed history tickets under his own ticket numbers (`BD-0035`).
 *
 * The workbook holds a phone ticket's result, not its story: one row per report with the response, repair and
 * follow-up minutes, and no events. So each ticket becomes a `pastBreakdown` with a `down` and a `close`, placed
 * like a typed row (the close two hours into the row's shift). A blank response is stored as 0, as on typed rows.
 * Two things the workbook has cannot be kept, and the plan counts both: a ticket's second log row (a ticket holds one
 * report) and its follow-up minutes (the importer derives those from events, and a row has none). The full ticket
 * (events, crew, open work) is only in his `/api/export`; these tickets load in a batch of their own so that batch
 * can be undone when that file arrives.
 */
const SHIFTS: Record<string, string> = { '1': '1', '1ST': '1', '2': '2', '2ND': '2', '3': '2' };

function names(value: string): string[] {
  const seen = new Set<string>();
  return value
    .split(',')
    .map((part) => part.trim())
    .filter((name) => {
      const key = normalizeKey(name);
      if (!name || seen.has(key)) return false;
      seen.add(key);
      return true;
    });
}

function closeOf(row: LogRow): { date: string; shiftCode: string; closedAt: string } {
  const date = isoDate(row.date);
  const shiftCode = SHIFTS[row.shift];
  const startsAt = shiftCode ? SHIFT_START[shiftCode] : undefined;
  if (!date || !shiftCode || !startsAt)
    throw new Error(`breakdown ${row.recordId} has an unreadable date or shift`);
  const closedAt = addMinutes(`${date}T${startsAt}:00${PLANT_OFFSET}`, CLOSE_INTO_SHIFT_MIN);
  return { date, shiftCode, closedAt };
}

function reportOf(row: LogRow): Record<string, unknown> {
  const { date, shiftCode, closedAt } = closeOf(row);
  const doneBy = names(row.doneBy);
  const done = new Set(doneBy.map(normalizeKey));
  return {
    kind: 'breakdown',
    problem: row.problem || NO_PROBLEM_TEXT,
    date,
    shiftCode,
    observedBy: OBSERVED_BY[normalizeKey(row.observedBy)] ?? null,
    correctiveAction: row.correctiveAction || null,
    downtimeMin: row.downMin,
    responseMin: row.responseMin ?? 0,
    repairMin: row.repairMin ?? Math.max(0, row.downMin - (row.responseMin ?? 0)),
    breakdownCategory: row.electMech || null,
    maintCode: row.maintCode || null,
    spareUsed: row.spares.join(', ') || null,
    rootCause: null,
    handoverName: null,
    doneBy,
    supportedBy: names(row.supportedBy).filter((name) => !done.has(normalizeKey(name))),
    submittedAt: closedAt,
    submittedBy: doneBy[0] ?? SUBMITTER_FALLBACK,
  };
}

/** One ticket from one log row (the first row of its ticket number). */
export function phoneTicket(first: LogRow): Record<string, unknown> {
  const { closedAt } = closeOf(first);
  const reportedAt = addMinutes(closedAt, -first.downMin);
  const report = reportOf(first);
  const submittedBy = report.submittedBy as string;
  const responseMin = first.responseMin ?? 0;
  return {
    legacyId: first.recordId,
    ref: first.ticketNo,
    entryType: 'pastBreakdown',
    kind: 'stopped',
    status: 'closed',
    machineCode: first.machineId,
    location: null,
    workType: null,
    problem: first.problem || NO_PROBLEM_TEXT,
    reportedAt,
    reportedByPerson: null,
    parentRef: null,
    state: stateFor(closedAt, submittedBy),
    events: [
      { type: 'down', at: reportedAt, by: null, text: null, payload: {} },
      { type: 'close', at: closedAt, by: submittedBy, text: null, payload: { kind: 'report' } },
    ],
    crew: [],
    segments: [],
    reports: [report],
    storedFigures: {
      responseMin,
      activeMin: 0,
      waitMin: 0,
      vendorMin: 0,
      handoverWaitMin: 0,
      downAccMin: 0,
      downtimeMin: first.downMin,
      followMin: null,
      repairMin: first.repairMin ?? Math.max(0, first.downMin - responseMin),
    },
  };
}

/** Identity aliases, one per normalised spelling (the first one seen), like the typed log's. */
function identity(values: Iterable<string>): Record<string, string> {
  const first = new Map<string, string>();
  for (const value of values)
    if (!first.has(normalizeKey(value))) first.set(normalizeKey(value), value);
  return Object.fromEntries([...first.values()].sort().map((value) => [value, value]));
}

/** The synthetic export of the phone tickets, with identity aliases like the typed log's. */
export function phoneExport(
  rows: readonly LogRow[],
  maintenanceCodes: Record<string, string>,
): SyntheticExport {
  const people = rows.flatMap((row) => names(row.doneBy));
  if (rows.some((row) => names(row.doneBy).length === 0)) people.push(SUBMITTER_FALLBACK);
  return {
    source: 'argus.synthetic-bhavin/v1',
    aliases: {
      machines: identity(rows.map((row) => row.machineId)),
      people: identity(people),
      maintenanceCodes,
    },
    tickets: rows.map(phoneTicket),
  };
}
