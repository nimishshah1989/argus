import { dayValue } from '../printed-page/printed.js';
import type { PrintedLog } from './serve.js';

/**
 * The log's pulse (Nimish, 15 Dec: "v bland"): what the last day and the last week look like against the plant's own
 * normal, drawn above the table so the page opens on where it hurts, not on a wall of equal rows. Everything is
 * counted from the engine's printed log the page already holds; nothing is asked of the server.
 *
 * Planned work is left out of every count here, as the analyses leave it out (`isPlanned`).
 */

const DASH = '—';
const COL = { date: 3, machine: 5, problem: 6, hours: 8, code: 9 } as const;
/** How many days the combo and the daily average look back over, ending on the last day on record. */
export const PULSE_DAYS = 30;
/** How many machines "hit hardest" names. */
const HARDEST = 3;

/** One calendar day: its breakdowns and their hours (NO DT rows count as a breakdown with no hours). */
export type PulseDay = { day: number; count: number; hours: number };

export type HardHit = { machine: string; count: number; hours: number };

export type LogPulse = {
  /** The last day on record (YYYYMMDD) and its totals. */
  last: PulseDay;
  /** The average day over the last 30 calendar days ending on `last`, quiet days counted as zero. */
  average: { count: number; hours: number };
  /** The last 7 days ending on `last`, and the 7 before them. */
  week: { count: number; hours: number };
  prevWeek: { count: number; hours: number };
  /** The last 30 calendar days, oldest first, a quiet day as zero. */
  days: PulseDay[];
  /** The machines that lost the most hours in the last 7 days, worst first (at most three). */
  hardest: HardHit[];
  /** Every day's totals, for the date group lines in the table. */
  byDay: ReadonlyMap<number, PulseDay>;
  /**
   * The old dashboard's three cards (Bhaven's review row 52), over every breakdown in the log, planned work left out:
   * the breakdowns (NO DT ones included), their downtime (NO DT at zero), and the hours NO DT entries recorded.
   */
  totals: LogTotals;
};

export type LogTotals = { count: number; hours: number; noDtHours: number; noDtCount: number };

/** The three totals; a NO DT entry's recorded hours come from the engine's detail beside the row. */
export function totalsOf(log: PrintedLog): LogTotals {
  const out: LogTotals = { count: 0, hours: 0, noDtHours: 0, noDtCount: 0 };
  log.rows.forEach((row, at) => {
    if (isPlanned(row)) return;
    const detail = log.detail[at];
    const noDt = detail?.noDt ?? cell(row, COL.code) === 'NO DT';
    out.count += 1;
    out.hours += hoursIn(cell(row, COL.hours));
    if (!noDt) return;
    out.noDtCount += 1;
    out.noDtHours += detail?.recordedHours ?? 0;
  });
  return out;
}

const cell = (row: readonly string[], at: number) => row[at] ?? '';

/**
 * Planned work, not a breakdown: code PM, or a job the app's PM schedule raised (its problem starts "PM due:", the
 * words `pm-generate`, `pm/start` and `pm-reschedule` write). A work request number alone says nothing: a breakdown
 * raised as general work is numbered WR- too.
 */
export function isPlanned(row: readonly string[]): boolean {
  return cell(row, COL.code) === 'PM' || cell(row, COL.problem).startsWith('PM due:');
}

/** A printed hours cell as a number; a dash (NO DT) or anything unreadable is no hours. */
function hoursIn(printed: string): number {
  if (printed === DASH || printed.trim() === '') return 0;
  const value = Number(printed.replaceAll(',', ''));
  return Number.isFinite(value) && value > 0 ? value : 0;
}

/** YYYYMMDD to a day count since 1970, so days can be stepped across months. */
function dayIndex(day: number): number {
  const y = Math.floor(day / 10000);
  const m = Math.floor((day % 10000) / 100);
  const d = day % 100;
  return Math.round(Date.UTC(y, m - 1, d) / 86_400_000);
}

function dayOfIndex(index: number): number {
  const date = new Date(index * 86_400_000);
  return date.getUTCFullYear() * 10000 + (date.getUTCMonth() + 1) * 100 + date.getUTCDate();
}

const sum = (days: readonly PulseDay[]) =>
  days.reduce((a, d) => ({ count: a.count + d.count, hours: a.hours + d.hours }), {
    count: 0,
    hours: 0,
  });

/** The machines with the most hours over the rows given, then the most breakdowns; only those that lost any. */
function hardestOf(rows: readonly (readonly string[])[]): HardHit[] {
  const by = new Map<string, HardHit>();
  for (const row of rows) {
    const machine = cell(row, COL.machine);
    if (machine === '') continue;
    const was = by.get(machine) ?? { machine, count: 0, hours: 0 };
    by.set(machine, {
      machine,
      count: was.count + 1,
      hours: was.hours + hoursIn(cell(row, COL.hours)),
    });
  }
  return [...by.values()]
    .filter((h) => h.hours > 0)
    .sort((a, b) => b.hours - a.hours || b.count - a.count || a.machine.localeCompare(b.machine))
    .slice(0, HARDEST);
}

/** The pulse of the printed log; null when it holds no dated breakdown. */
export function pulseOf(log: PrintedLog | null): LogPulse | null {
  if (log === null) return null;
  const stops = log.rows.filter((row) => !isPlanned(row) && dayValue(cell(row, COL.date)) > 0);
  if (stops.length === 0) return null;
  const byDay = new Map<number, PulseDay>();
  for (const row of stops) {
    const day = dayValue(cell(row, COL.date));
    const was = byDay.get(day) ?? { day, count: 0, hours: 0 };
    byDay.set(day, { day, count: was.count + 1, hours: was.hours + hoursIn(cell(row, COL.hours)) });
  }
  const lastDay = Math.max(...byDay.keys());
  const end = dayIndex(lastDay);
  const span = (from: number, to: number): PulseDay[] => {
    const out: PulseDay[] = [];
    for (let i = from; i <= to; i += 1) {
      const day = dayOfIndex(i);
      out.push(byDay.get(day) ?? { day, count: 0, hours: 0 });
    }
    return out;
  };
  const days = span(end - PULSE_DAYS + 1, end);
  const total = sum(days);
  const weekStart = end - 6;
  const inWeek = stops.filter((row) => {
    const at = dayIndex(dayValue(cell(row, COL.date)));
    return at >= weekStart && at <= end;
  });
  return {
    last: byDay.get(lastDay)!,
    average: { count: total.count / PULSE_DAYS, hours: total.hours / PULSE_DAYS },
    week: sum(span(weekStart, end)),
    prevWeek: sum(span(weekStart - 7, weekStart - 1)),
    days,
    hardest: hardestOf(inWeek),
    byDay,
    totals: totalsOf(log),
  };
}

/** YYYYMMDD as the log prints a date (`14-12-2026`), for matching a row's printed date. */
export function printedDay(day: number): string {
  const s = String(day);
  return `${s.slice(6, 8)}-${s.slice(4, 6)}-${s.slice(0, 4)}`;
}
