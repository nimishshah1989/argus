import type { LeaveSettings, LeaveStatus, LeaveType } from '@uptimo/shared/leave';

/**
 * The pure rules of leave (ADR 0431): how many days a request is, which leave year it counts in, what is left of each
 * allowance, and what makes a new request wrong. Days are calendar days: a company's weekly off is not subtracted.
 */

const DAY_SHAPE = /^\d{4}-\d{2}-\d{2}$/;
/** A real calendar day in YYYY-MM-DD: the shape alone lets 2027-02-29 through. */
const DAY = {
  test: (s: string): boolean =>
    DAY_SHAPE.test(s) && new Date(`${s}T00:00:00Z`).toISOString().slice(0, 10) === s,
};
const MS_DAY = 86_400_000;

/** The longest one request may be. */
export const LEAVE_MAX_DAYS = 120;

const toMs = (d: string): number => Date.parse(`${d}T00:00:00Z`);
const fromMs = (ms: number): string => new Date(ms).toISOString().slice(0, 10);

/** Days in a request: every calendar day from the first to the last, or half a day. */
export function leaveDays(from: string, to: string, halfDay: boolean): number {
  if (!DAY.test(from) || !DAY.test(to) || to < from) return 0;
  if (halfDay) return 0.5;
  return Math.round((toMs(to) - toMs(from)) / MS_DAY) + 1;
}

/** The leave year a day falls in, as first and last day. */
export function leaveYearOf(day: string, startsMonth: number): { from: string; to: string } {
  const y = Number(day.slice(0, 4));
  const m = Number(day.slice(5, 7));
  const startYear = m >= startsMonth ? y : y - 1;
  const from = `${startYear}-${String(startsMonth).padStart(2, '0')}-01`;
  const next = new Date(Date.UTC(startYear + 1, startsMonth - 1, 1));
  return { from, to: fromMs(next.getTime() - MS_DAY) };
}

export interface LeaveSpan {
  from: string;
  to: string;
}

export const spansOverlap = (a: LeaveSpan, b: LeaveSpan): boolean =>
  a.from <= b.to && b.from <= a.to;

/** Whether a day falls inside a span. */
export const spanCovers = (s: LeaveSpan, day: string): boolean => s.from <= day && day <= s.to;

export interface LeaveRow extends LeaveSpan {
  typeCode: string;
  days: number;
  status: LeaveStatus;
}

export interface LeaveBalanceLine {
  typeCode: string;
  label: string;
  allowed: number | null;
  taken: number;
  waiting: number;
  left: number | null;
}

/** Each type's allowance, taken (approved) and waiting days in one leave year. A request counts in its first day's year. */
export function leaveBalance(
  types: readonly LeaveType[],
  rows: readonly LeaveRow[],
  year: LeaveSpan,
): LeaveBalanceLine[] {
  return types.map((t) => {
    const mine = rows.filter((r) => r.typeCode === t.code && spanCovers(year, r.from));
    const sum = (s: LeaveStatus): number =>
      mine.filter((r) => r.status === s).reduce((n, r) => n + r.days, 0);
    const taken = sum('approved');
    return {
      typeCode: t.code,
      label: t.label,
      allowed: t.daysPerYear,
      taken,
      waiting: sum('waiting'),
      left: t.daysPerYear === null ? null : t.daysPerYear - taken,
    };
  });
}

export type LeaveProblem =
  'bad_dates' | 'too_long' | 'half_day_needs_one_day' | 'unknown_type' | 'overlaps';

export interface NewLeave extends LeaveSpan {
  typeCode: string;
  halfDay: boolean;
}

/**
 * What makes a new request wrong, or null. Only waiting and approved requests of the same person block a new one:
 * refused and cancelled requests free their days. Going over an allowance is not a problem here; `overAllowance`
 * says by how much, and the person who signs decides.
 */
export function leaveProblem(
  n: NewLeave,
  settings: LeaveSettings,
  existing: readonly LeaveRow[],
): LeaveProblem | null {
  if (!DAY.test(n.from) || !DAY.test(n.to) || n.to < n.from) return 'bad_dates';
  if (leaveDays(n.from, n.to, false) > LEAVE_MAX_DAYS) return 'too_long';
  if (n.halfDay && n.from !== n.to) return 'half_day_needs_one_day';
  if (!settings.types.some((t) => t.code === n.typeCode)) return 'unknown_type';
  const live = existing.filter((r) => r.status === 'waiting' || r.status === 'approved');
  if (live.some((r) => spansOverlap(r, n))) return 'overlaps';
  return null;
}

/** Days a new request would go over its type's allowance in its year, counting waiting requests too; 0 when not. */
export function overAllowance(
  n: NewLeave,
  settings: LeaveSettings,
  existing: readonly LeaveRow[],
): number {
  const type = settings.types.find((t) => t.code === n.typeCode);
  if (!type || type.daysPerYear === null) return 0;
  const year = leaveYearOf(n.from, settings.yearStartsMonth);
  const [line] = leaveBalance([type], existing, year);
  const want = leaveDays(n.from, n.to, n.halfDay);
  return Math.max(0, line!.taken + line!.waiting + want - type.daysPerYear);
}

/** A request may be taken back while waiting, or once approved until its first day has come. */
export function mayCancelLeave(status: LeaveStatus, from: string, today: string): boolean {
  if (status === 'waiting') return true;
  return status === 'approved' && today < from;
}
