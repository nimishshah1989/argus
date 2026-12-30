import { isProduction } from './machine-facts.js';
import type { EngineData, ReportRow, TicketRow } from './types.js';

/**
 * A breakdown report with the ticket that says which log it came from: a report carries no source of its own
 * (R13). This is the one seam every figure uses to tell the old log from the live app's tickets.
 */
export interface SourcedReport {
  report: ReportRow;
  ticket: TicketRow;
}

/**
 * Every report whose ticket is in the snapshot, so its source resolves; an unlinked report has no source. A support
 * job's report is left out (ADR 0066): the machine kept running, so it is no breakdown, and Bhavin's log never lists one.
 */
export function sourcedReports(data: EngineData): SourcedReport[] {
  const size = data.reports.length + data.tickets.length + data.tasks.length;
  const kept = sourced.get(data.reports);
  if (kept && kept.tickets === data.tickets && kept.tasks === data.tasks && kept.size === size) {
    return kept.rows;
  }
  const tickets = new Map([...data.tickets, ...data.tasks].map((ticket) => [ticket.id, ticket]));
  const rows = data.reports.flatMap((report) => {
    const ticket = report.ticketId === null ? undefined : tickets.get(report.ticketId);
    return ticket && ticket.kind !== 'support' ? [Object.freeze({ report, ticket })] : [];
  });
  Object.freeze(rows);
  sourced.set(data.reports, { tickets: data.tickets, tasks: data.tasks, size, rows });
  return rows;
}

/**
 * The join above, kept per report list: fifty figures ask for it on the same data, and a list is never edited in
 * place once a run holds it, so the same lists give the same rows. The joined list and each of its rows are frozen,
 * so a figure that sorts, pushes to or edits the shared join throws; callers filter or copy it first. (The frozen-input
 * test in `engine-scale.test.ts` covers the input rows; this freeze covers the join.)
 */
const sourced = new WeakMap<
  readonly ReportRow[],
  {
    tickets: readonly TicketRow[];
    tasks: readonly TicketRow[];
    size: number;
    rows: SourcedReport[];
  }
>();

/** Preventive maintenance is never a breakdown, whichever figure asks. */
export const isPm = (row: SourcedReport): boolean => row.report.maintCode === 'PM';

/** An entry attended outside production hours or during lunch: a breakdown with no downtime hours. */
export const isNoDowntime = (row: SourcedReport): boolean => row.report.maintCode === 'NO DT';

export const isHistory = (row: SourcedReport): boolean => row.ticket.source === 'history';

const SHIFT_ALIASES: Record<string, string> = { '1ST': '1', '2ND': '2' };

/**
 * A report's shift as the settings spell it: `1ST` and `2ND` are shift 1 and shift 2 (R8). The shift split groups by
 * this same key, so a row cannot count in one shift for one figure and another shift for the other.
 */
export function shiftKey(report: ReportRow): string {
  const raw = report.shift.trim().toUpperCase();
  return SHIFT_ALIASES[raw] ?? raw;
}

/** DATA-MAP section 2's own pair: machine, date, shift and downtime together. */
export const reportKey = (report: ReportRow): string =>
  `${report.machineId}|${report.date}|${shiftKey(report)}|${report.downtimeMin}`;

/**
 * The breakdown log A1 reads (ADR 0064): every history row, and every report closed live in the app, less a live report
 * whose machine, date, shift and downtime equal a history row's: that is the same breakdown loaded twice.
 */
export function breakdownLog(data: EngineData): SourcedReport[] {
  const rows = sourcedReports(data);
  const held = new Set(rows.filter(isHistory).map((row) => reportKey(row.report)));
  return rows.filter((row) => isHistory(row) || !held.has(reportKey(row.report)));
}

/**
 * The breakdown log the figures count (ADR 0068): `breakdownLog`, with a live report kept only when its machine is a
 * production machine (`isProduction`: CNC, not excluded). Bhavin's Breakdown Log holds production CNC machines only;
 * a breakdown raised in the app on any other machine is his "Other BD" sheet, as the answer key's 7 live non-CNC rows
 * are. A history row stays unless its machine is known to be outside CNC (ADR 0397): his export wrote Conventional,
 * Utility and Process rows into the same sheet, marked by section, and his CNC figures never counted them. A history
 * row on a machine the plant's lists do not hold stays, as before. On the answer key this is exactly its history rows.
 */
/**
 * Segments whose history rows stay in the CNC figures: CNC itself, a machine with no segment, and the plant's own Robot
 * segment, which keeps today's behaviour until its own decision (ADR 0397 point 4).
 */
const IN_CNC_FIGURES = new Set(['', 'CNC', 'Robot']);

export function countedLog(data: EngineData): SourcedReport[] {
  const kept = counted.get(data);
  if (kept) return kept.rows;
  const production = new Set(data.machines.filter(isProduction).map((machine) => machine.id));
  const outsideCnc = new Set(
    data.machines
      .filter((machine) => !IN_CNC_FIGURES.has(machine.segment?.trim() ?? ''))
      .map((machine) => machine.id),
  );
  const rows = Object.freeze(
    breakdownLog(data).filter((row) =>
      isHistory(row) ? !outsideCnc.has(row.report.machineId) : production.has(row.report.machineId),
    ),
  ) as SourcedReport[];
  counted.set(data, { rows, ids: new Set(rows.map((row) => row.report.id)) });
  return rows;
}

/** The report ids `countedLog` holds, for a figure that walks the whole join and asks of each row. */
export function countedIds(data: EngineData): ReadonlySet<string> {
  countedLog(data);
  return counted.get(data)!.ids;
}

/**
 * Log numbers for a counted log (ADR 0068): history rows as `logNumbers` numbers them, and a live row after the
 * highest of those, in date order, so a breakdown raised in the app continues the log and never takes an imported Sr
 * No. A row that already carries a number (the engine writes them before any cut) keeps it.
 */
export function countedLogNumbers(rows: readonly SourcedReport[]): number[] {
  const numbers = new Array<number>(rows.length);
  const history = rows.flatMap((row, index) => (isHistory(row) ? [{ row, index }] : []));
  const historyNumbers = logNumbers(history.map(({ row }) => row));
  history.forEach(({ index }, at) => (numbers[index] = historyNumbers[at]!));
  const live = rows.flatMap((row, index) => (isHistory(row) ? [] : [{ row, index }]));
  // After every number already taken: the history's, and any a live row already carries.
  const taken = [...historyNumbers, ...live.map(({ row }) => row.report.srNo ?? 0)];
  const top = taken.reduce((max, n) => (n > max ? n : max), 0);
  let next = top;
  live.sort((left, right) =>
    left.row.report.date === right.row.report.date
      ? left.index - right.index
      : left.row.report.date < right.row.report.date
        ? -1
        : 1,
  );
  for (const { row, index } of live) numbers[index] = row.report.srNo ?? (next += 1);
  return numbers;
}

/** `countedLog` per engine data: the figures of one run ask for it many times over the same data. */
const counted = new WeakMap<EngineData, { rows: SourcedReport[]; ids: ReadonlySet<string> }>();

/** The machines the plant leaves out of breakdown hours; they stay in the fleet totals. */
export function excludedMachineIds(data: EngineData): ReadonlySet<string> {
  return new Set(data.settings?.excludedMachineIds ?? []);
}

/**
 * The platform's own hours for one row: recorded hours where the workbook has the column, minutes otherwise, and
 * zero for a NO-DT entry (the key's sub-label says its recorded time shows separately, not in downtime totals).
 */
export function effectiveHours(report: ReportRow): number {
  if (report.maintCode === 'NO DT') return 0;
  return report.recordedHours ?? report.downtimeMin / 60;
}

/**
 * The stable log number of each row: the workbook's own number where it has one (the platform's permanent Sr No,
 * gaps and all), else the row's place in date order, which is how the platform numbers a log it did not import.
 */
export function logNumbers(rows: readonly SourcedReport[]): number[] {
  const order = rows.map((row, index) => ({ row, index }));
  order.sort((left, right) =>
    left.row.report.date === right.row.report.date
      ? left.index - right.index
      : left.row.report.date < right.row.report.date
        ? -1
        : 1,
  );
  const numbers = new Array<number>(rows.length);
  order.forEach(({ index }, position) => {
    numbers[index] = position + 1;
  });
  rows.forEach((row, index) => {
    const recorded = row.report.srNo;
    if (recorded !== null && recorded !== undefined) numbers[index] = recorded;
  });
  return numbers;
}
