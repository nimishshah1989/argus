import type { BreakdownReportBody, Config } from '../../../api.js';
import {
  DONE_SLOTS,
  buildReportBody,
  tenantToday,
  type ReportValues,
} from '../../../components/reportFields.js';

/**
 * Bhaven's review row 58 (ADR 0212): a breakdown logged by hand from the Breakdown log, with the old platform's
 * fields. It is filed as a past breakdown (`POST /api/v1/tickets/past`): a closed ticket with its report, so it shows
 * in the log and in every figure like any other.
 */
export interface AddValues extends ReportValues {
  machineId: string;
  /** The plant's clock time the machine stopped, `HH:MM`. */
  stoppedAt: string;
}

/** A blank form: today in the plant, nobody picked; an empty shift is the one the stop falls in (the server finds it). */
export function blankAdd(config: Config, at: Date = new Date()): AddValues {
  return {
    machineId: '',
    stoppedAt: '',
    problem: '',
    observedBy: '',
    correctiveAction: '',
    doneBy: Array.from({ length: DONE_SLOTS }, () => ''),
    supportedBy: '',
    downtimeMin: '',
    responseMin: '',
    repairMin: '',
    breakdownCategory: '',
    failureComponent: '',
    spareUsed: '',
    handoverName: '',
    date: tenantToday(config.timeZone, at),
    shiftCode: '',
  };
}

/** What `POST /api/v1/tickets/past` takes, as sent: times as ISO text. */
export interface PastRequest {
  machineId: string;
  reportedAt: string;
  workStartedAt?: string;
  runningAt: string;
  problem: string;
  report: BreakdownReportBody;
}

const DAY = /^\d{4}-\d{2}-\d{2}$/;
const CLOCK = /^\d{2}:\d{2}$/;

/** Whole minutes typed in a box, or null when the box is empty or not a number. */
export function typedMinutes(value: string): number | null {
  if (!value.trim()) return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed >= 0 ? Math.round(parsed) : null;
}

/** What the old form required (marked *): machine, date, the time it stopped, the problem, the downtime, category and code. */
export function addReady(values: AddValues): boolean {
  return Boolean(
    values.machineId &&
    DAY.test(values.date) &&
    CLOCK.test(values.stoppedAt) &&
    values.problem.trim() &&
    typedMinutes(values.downtimeMin) !== null &&
    values.breakdownCategory &&
    values.failureComponent.trim(),
  );
}

/** Minutes the zone is ahead of UTC at that instant (India: 330). */
function zoneOffsetMin(at: Date, timeZone: string): number {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone,
    hourCycle: 'h23',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  }).formatToParts(at);
  const n = (type: string) => Number(parts.find((p) => p.type === type)?.value ?? 0);
  const wall = Date.UTC(n('year'), n('month') - 1, n('day'), n('hour'), n('minute'));
  return Math.round((wall - Math.floor(at.getTime() / 60000) * 60000) / 60000);
}

/** The instant a plant clock reads `date` `time` in its zone (the browser's zone when the plant names none). */
export function plantInstant(date: string, time: string, timeZone?: string): Date {
  const [y = 0, m = 1, d = 1] = date.split('-').map(Number);
  const [hh = 0, mm = 0] = time.split(':').map(Number);
  const asUtc = Date.UTC(y, m - 1, d, hh, mm);
  if (!timeZone) return new Date(y, m - 1, d, hh, mm);
  const first = asUtc - zoneOffsetMin(new Date(asUtc), timeZone) * 60000;
  return new Date(asUtc - zoneOffsetMin(new Date(first), timeZone) * 60000);
}

const plus = (at: Date, minutes: number): Date => new Date(at.getTime() + minutes * 60000);

/**
 * The request body: the stop at the date and time typed, running again after the downtime typed, work started after
 * the response time when one is typed (never after the machine ran). The report carries every other field.
 */
export function pastBody(values: AddValues, timeZone?: string): PastRequest {
  const reportedAt = plantInstant(values.date, values.stoppedAt, timeZone);
  const downtime = typedMinutes(values.downtimeMin) ?? 0;
  const response = typedMinutes(values.responseMin);
  const runningAt = plus(reportedAt, downtime);
  const report = buildReportBody(values);
  return {
    machineId: values.machineId,
    reportedAt: reportedAt.toISOString(),
    ...(response !== null && response <= downtime
      ? { workStartedAt: plus(reportedAt, response).toISOString() }
      : {}),
    runningAt: runningAt.toISOString(),
    problem: values.problem.trim(),
    // The past route files the report as written, so the log's Code column needs the code named as well (the close
    // route derives it from the failure code; this one does not).
    report: { ...report, problem: undefined, maintCode: report.failureComponent },
  };
}
