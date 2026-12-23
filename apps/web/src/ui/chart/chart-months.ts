import { createContext } from 'react';
import type { ChartSeries, ChartSpec } from './chart-spec.js';

/**
 * A month axis runs from the first month with data to the last one (Nimish, 23 Dec 2026; ADR 0321). The engine prints
 * every month from January of the first recorded year, so a plant whose records start in December drew eleven empty
 * months before its line. Months with no value in any series are dropped at both ends; a gap in the middle stays, so a
 * month the plant recorded nothing in still shows as a gap. A zero is a value: it is never dropped.
 *
 * A month the records cover only part of is named on the axis: the first recorded month, when the records start after
 * its first day (it counts the whole month's hours, so a rate such as MTBF jumps there), reads `Dec 25 (part)`; the
 * run's own month, not over yet, reads `Dec 26 (so far)`.
 */

/** The days a figures read knows: its run date, the plant's first record, and the year a label without one is in. */
export interface MonthDays {
  asOf: string;
  firstDay?: string;
  /** The year of a label with none ("Jan"): a one-year read's own year. */
  year: number;
}

/** Set by the analytics frame from its figures read; a chart outside it marks no part month. */
export const MonthDaysContext = createContext<MonthDays | null>(null);

const NAMES = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** `2025-12` for "Dec 25", "Dec 2025" or, in `year`, "Dec"; null for a label already marked or not a month. */
function monthOf(label: string, year: number): string | null {
  const found = /^([A-Z][a-z]{2})(?:[ -]'?(\d{2}|\d{4}))?$/.exec(label.trim());
  const at = found ? NAMES.indexOf(found[1]!) : -1;
  if (!found || at < 0) return null;
  const digits = found[2];
  const full =
    digits === undefined ? year : digits.length === 2 ? 2000 + Number(digits) : Number(digits);
  return `${full}-${String(at + 1).padStart(2, '0')}`;
}

const lastDay = (day: string): boolean => {
  const [y, m, d] = day.split('-').map(Number) as [number, number, number];
  return new Date(Date.UTC(y, m, 0)).getUTCDate() === d;
};

/** The label with its part named: `(so far)` for the run's unfinished month, `(part)` for a first month begun late. */
function marked(label: string, days: MonthDays): string {
  const month = monthOf(label, days.year);
  if (month === null) return label;
  if (month === days.asOf.slice(0, 7) && !lastDay(days.asOf)) return `${label} (so far)`;
  if (days.firstDay && month === days.firstDay.slice(0, 7) && !days.firstDay.endsWith('-01'))
    return `${label} (part)`;
  return label;
}

/** `Jan`, `Jan 25`, `Jan 2026`, the old tool's `Dec*` for a part month, or `Dec 25 (part)` (ADR 0321). */
const MONTH =
  /^(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)(?:[ -]'?\d{2}|[ -]\d{4})?\*?(?: \(.*\))?$/;

/** Every category is a month name ("Jan", "Jan 25", "Jan 2026"), and there are enough to call it a month axis. */
export const isMonthAxis = (categories: readonly string[]): boolean =>
  categories.length >= 3 && categories.every((label) => MONTH.test(label.trim()));

const empty = (value: number | null | undefined): boolean =>
  value === undefined || value === null || Number.isNaN(value);

/** The first and one-past-last index with a value in any series; null when no month has one. */
function span(length: number, series: readonly ChartSeries[]): [number, number] | null {
  const filled = (at: number) => series.some((s) => !empty(s.values[at]));
  let first = 0;
  while (first < length && !filled(first)) first += 1;
  if (first === length) return null;
  let end = length;
  while (end > first && !filled(end - 1)) end -= 1;
  return [first, end];
}

function cut(series: ChartSeries, [first, end]: [number, number]): ChartSeries {
  return {
    ...series,
    values: series.values.slice(first, end),
    ...(series.tones ? { tones: series.tones.slice(first, end) } : {}),
    ...(series.details ? { details: series.details.slice(first, end) } : {}),
  };
}

/**
 * The spec with its month axis cut to the months that hold data, and its part months named when `days` is known; any
 * other chart is unchanged.
 */
export function fitMonths(spec: ChartSpec, days?: MonthDays | null): ChartSpec {
  if (spec.kind !== 'line' && spec.kind !== 'bar' && spec.kind !== 'mixed') return spec;
  if (!isMonthAxis(spec.categories)) return spec;
  const fitted = cutMonths(days ? fromFirst(spec, days) : spec);
  return days ? { ...fitted, categories: fitted.categories.map((c) => marked(c, days)) } : fitted;
}

/**
 * The months before the plant's first record are not data, even where a chart counts them as 0 (the annual report's
 * months of a year the records start late in): a known first record drops them whatever they hold.
 */
function fromFirst(spec: MonthSpec, days: MonthDays): MonthSpec {
  const first = days.firstDay?.slice(0, 7);
  if (first === undefined) return spec;
  let start = 0;
  while (start < spec.categories.length - 1) {
    const month = monthOf(spec.categories[start]!, days.year);
    if (month === null || month >= first) break;
    start += 1;
  }
  return start === 0 ? spec : sliced(spec, [start, spec.categories.length]);
}

function sliced(spec: MonthSpec, at: [number, number]): MonthSpec {
  const categories = spec.categories.slice(at[0], at[1]);
  if (spec.kind === 'mixed')
    return {
      ...spec,
      categories,
      bars: spec.bars.map((s) => cut(s, at)),
      ...(spec.line ? { line: cut(spec.line, at) } : {}),
    };
  return { ...spec, categories, series: spec.series.map((s) => cut(s, at)) };
}

type MonthSpec = Extract<ChartSpec, { kind: 'line' | 'bar' | 'mixed' }>;

/** The months with a value in any series, from the first to the last. */
function cutMonths(spec: MonthSpec): MonthSpec {
  const all =
    spec.kind === 'mixed' ? [...spec.bars, ...(spec.line ? [spec.line] : [])] : spec.series;
  const at = span(spec.categories.length, all);
  if (at === null || (at[0] === 0 && at[1] === spec.categories.length)) return spec;
  return sliced(spec, at);
}
