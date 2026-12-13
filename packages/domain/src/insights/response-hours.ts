import { basis, inWindow, round1, analysisFrom } from './common.js';
import type { Basis, InsightInput } from './types.js';

/**
 * Insight 4, response time by hour and weekday: minutes from a breakdown being reported to someone starting on it,
 * read from the report (history rows carry it too). The hour is the ticket's report time in the plant's zone. A row
 * reported at exactly 00:00 is a date with no time (old imports), so it counts in its shift but not in any hour.
 *
 * Medians, not averages: one breakdown left overnight would otherwise drag a whole hour band. A band needs at least
 * five rows before it prints a median.
 */
export interface Cell {
  rows: number;
  medianMin: number | null;
}

export interface ResponseHours {
  basis: Basis;
  plant: Cell;
  /** Two-hour bands from 00:00, index 0..11. */
  byBand: Cell[];
  /** Monday = 0 .. Sunday = 6. */
  byWeekday: Cell[];
  /** `byGrid[weekday][band]`. */
  byGrid: Cell[][];
  byShift: ({ shift: string } & Cell)[];
  /** The slowest band with enough rows, when its median is at least twice the plant's. */
  slowest: { band: number; medianMin: number; times: number } | null;
}

const NEEDED = 30;
const BAND_MIN_ROWS = 5;
const SLOW_TIMES = 2;

function median(values: readonly number[]): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid]! : (sorted[mid - 1]! + sorted[mid]!) / 2;
}

const cellOf = (values: readonly number[], least = 1): Cell => ({
  rows: values.length,
  medianMin: values.length >= least ? round1(median(values)!) : null,
});

const clocks = new Map<string, Intl.DateTimeFormat>();

/** The local hour (0..23) and weekday (Monday 0) of an instant; null at exactly local midnight. */
export function localSlot(
  instant: string,
  timeZone: string,
): { hour: number; weekday: number } | null {
  let clock = clocks.get(timeZone);
  if (!clock) {
    clock = new Intl.DateTimeFormat('en-GB', {
      timeZone,
      hour: '2-digit',
      minute: '2-digit',
      weekday: 'short',
      hourCycle: 'h23',
    });
    clocks.set(timeZone, clock);
  }
  const parts = Object.fromEntries(
    clock.formatToParts(new Date(instant)).map((p) => [p.type, p.value]),
  );
  const hour = Number(parts.hour);
  const minute = Number(parts.minute);
  if (hour === 0 && minute === 0) return null;
  const weekday = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].indexOf(parts.weekday ?? '');
  return weekday < 0 ? null : { hour, weekday };
}

export function responseHours(input: InsightInput): ResponseHours {
  const from = analysisFrom(input);
  const tickets = new Map(input.tickets.map((t) => [t.id, t]));
  const rows = input.reports.filter(
    (r) =>
      r.maintCode !== 'PM' &&
      r.readings === null &&
      r.responseMin !== null &&
      r.responseMin >= 0 &&
      // The old history has no response time (stored as 0) and no clock time; only app tickets count.
      r.ticketId !== null &&
      tickets.get(r.ticketId)?.source === 'live' &&
      inWindow(r.date, from, input.asOf),
  );
  const bands: number[][] = Array.from({ length: 12 }, () => []);
  const weekdays: number[][] = Array.from({ length: 7 }, () => []);
  const grid: number[][][] = Array.from({ length: 7 }, () => Array.from({ length: 12 }, () => []));
  const shifts = new Map<string, number[]>();
  let timed = 0;
  for (const row of rows) {
    const minutes = row.responseMin!;
    shifts.set(row.shift, [...(shifts.get(row.shift) ?? []), minutes]);
    const ticket = row.ticketId ? tickets.get(row.ticketId) : undefined;
    const slot = ticket ? localSlot(ticket.reportedAt, input.timeZone) : null;
    if (!slot) continue;
    timed += 1;
    const band = Math.floor(slot.hour / 2);
    bands[band]!.push(minutes);
    weekdays[slot.weekday]!.push(minutes);
    grid[slot.weekday]![band]!.push(minutes);
  }
  const plant = cellOf(rows.map((r) => r.responseMin!));
  const byBand = bands.map((values) => cellOf(values, BAND_MIN_ROWS));
  let slowest: ResponseHours['slowest'] = null;
  if (plant.medianMin !== null && plant.medianMin > 0) {
    byBand.forEach((cell, band) => {
      if (cell.medianMin === null) return;
      const times = cell.medianMin / plant.medianMin!;
      if (times >= SLOW_TIMES && (!slowest || cell.medianMin > slowest.medianMin))
        slowest = { band, medianMin: cell.medianMin, times: round1(times) };
    });
  }
  return {
    basis: basis(timed, NEEDED, from, input.asOf),
    plant,
    byBand,
    byWeekday: weekdays.map((values) => cellOf(values, BAND_MIN_ROWS)),
    byGrid: grid.map((row) => row.map((values) => cellOf(values, BAND_MIN_ROWS))),
    byShift: [...shifts]
      .map(([shift, values]) => ({ shift, ...cellOf(values) }))
      .sort((a, b) => a.shift.localeCompare(b.shift)),
    slowest,
  };
}
