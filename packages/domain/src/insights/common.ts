import { plantDay } from '../analytics/plant-day.js';
import { dayNumber, dmyOfDay } from '../analytics/plant-date.js';
import type { Basis, InsightInput, InsightTicket } from './types.js';

/** How far back each insight reads by default, in days ending on the as-of date. */
export const WINDOW_DAYS = { live: 90, history: 365 } as const;

const DAY_MS = 86_400_000;

/** The plant date `days - 1` days before `asOf`, so the window holds exactly `days` plant dates. */
export function windowStart(asOf: string, days: number): string {
  const end = dayNumber(asOf);
  if (end === null) throw new Error(`Not a plant date: ${asOf}`);
  return isoOfDay(end - (days - 1));
}

export function isoOfDay(day: number): string {
  return new Date(day * DAY_MS).toISOString().slice(0, 10);
}

/** Whole days from `a` to `b` (plant dates); null if either is not a date. */
export function daysBetween(a: string, b: string): number | null {
  const from = dayNumber(a);
  const to = dayNumber(b);
  return from === null || to === null ? null : to - from;
}

export function inWindow(date: string, from: string, to: string): boolean {
  return date >= from && date <= to;
}

export function basis(rows: number, needed: number, from: string, to: string): Basis {
  return { rows, needed, enough: rows >= needed, from, to };
}

export const round1 = (value: number): number => Math.round(value * 10) / 10;

export const hoursOf = (minutes: number): number => round1(minutes / 60);

/** Hours lost over a window of `days`, spread to a 30-day month. */
export const perMonth = (minutes: number, days: number): number =>
  round1(((minutes / 60) * 30) / days);

/** A month's hours priced over a year, or null when the reader may not see money. */
export function rupeesYear(hoursMonth: number, input: InsightInput): number | null {
  return input.rupeesPerHour === null ? null : Math.round(hoursMonth * 12 * input.rupeesPerHour);
}

/** The ticket's close as a plant date; null while it is open. */
export function closedDay(ticket: InsightTicket, timeZone: string): string | null {
  return ticket.closedAt === null ? null : plantDay(ticket.closedAt, timeZone);
}

/**
 * The live breakdowns closed in the window: a stopped machine, closed (not cancelled), raised on the floor, desk, QR
 * or WhatsApp. Planned PM and inspection jobs and imported history rows carry no time split, so they never count here.
 */
export function closedLiveBreakdowns(input: InsightInput, from: string): InsightTicket[] {
  return input.tickets.filter((ticket) => {
    if (ticket.kind !== 'stopped' || ticket.status !== 'closed' || ticket.source !== 'live')
      return false;
    if (ticket.raisedChannel === 'pm' || ticket.raisedChannel === 'inspection') return false;
    const day = closedDay(ticket, input.timeZone);
    return day !== null && inWindow(day, from, input.asOf);
  });
}

export function byId<T extends { id: string }>(rows: readonly T[]): Map<string, T> {
  return new Map(rows.map((row) => [row.id, row]));
}

export function groupBy<T>(rows: readonly T[], keyOf: (row: T) => string | null): Map<string, T[]> {
  const groups = new Map<string, T[]>();
  for (const row of rows) {
    const key = keyOf(row);
    if (key === null) continue;
    const list = groups.get(key);
    if (list) list.push(row);
    else groups.set(key, [row]);
  }
  return groups;
}

export const sum = (values: readonly number[]): number =>
  values.reduce((total, value) => total + value, 0);

/** A plant date in the platform's written form, for a sentence a person reads. */
export function dmyOf(date: string): string {
  const day = dayNumber(date);
  return day === null ? date : dmyOfDay(day);
}

/** Minutes between two instants, never below zero. */
export function minutesBetween(a: string, b: string): number {
  return Math.max(0, Math.round((Date.parse(b) - Date.parse(a)) / 60_000));
}
