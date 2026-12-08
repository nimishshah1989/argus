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
