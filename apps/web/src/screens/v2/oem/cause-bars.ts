import { OEM_CAUSES, OEM_CAUSE_LABELS, type OemCause } from '@uptimo/shared/oem-cause';
import type { BarSpec, ChartTone } from '../../../ui/chart/chart-spec.js';
import type { RegisterTable } from '../figures/read.js';

/** One breakdown on a young machine, as the stacked cause bars need it: its make and model, hours and cause. */
export type CauseFact = { ticketId?: string; group: string; hours: number; cause: OemCause };

/** The chart's own words, and each cause's label in the reader's words. */
export type CauseBarWords = {
  title: string;
  sub: string;
  aria: string;
  category: string;
  value: string;
  causes: Record<OemCause, string>;
};

/** At most this many makes and models are drawn (largest first); the rest stay in the tables. */
const MOST = 10;

/** Whose side each cause is on, in the chart's tones: the maker's in the alarm colour, not decided quiet. */
const TONE: Record<OemCause, ChartTone> = {
  oem: 'danger',
  install: 'warning',
  ours: 'info',
  undecided: 'muted',
};

const col = (table: RegisterTable, name: string) => table.header.indexOf(name);

/**
 * Every breakdown on a young machine, from the engine's own tables (English headers, as the engine prints them): the
 * breakdown table gives machine, hours and cause, the Machines table gives each machine's make and model. A breakdown
 * whose machine is not in the Machines table is grouped under its machine code; a row with no finite hours is skipped.
 */
export function causeFacts(tables: readonly RegisterTable[]): CauseFact[] {
  const list = tables.find((t) => t.header.includes('Cause') && t.header.includes('Hours'));
  const machines = tables.find(
    (t) => t.header.includes('Make and model') && t.header[0] === 'Machine',
  );
  if (!list) return [];
  const modelOf = new Map<string, string>();
  if (machines) {
    const [m, g] = [col(machines, 'Machine'), col(machines, 'Make and model')];
    for (const row of machines.rows) modelOf.set(row[m] ?? '', row[g] ?? '');
  }
  const [m, h, c] = [col(list, 'Machine'), col(list, 'Hours'), col(list, 'Cause')];
  return list.rows.flatMap((row, i) => {
    const hours = Number(row[h]);
    const cause = OEM_CAUSES.find((k) => OEM_CAUSE_LABELS[k] === row[c]) ?? 'undecided';
    const code = row[m] ?? '';
    if (!Number.isFinite(hours)) return [];
    const ticketId = list.rowTicketIds?.[i] || undefined;
    return [{ ...(ticketId ? { ticketId } : {}), group: modelOf.get(code) || code, hours, cause }];
  });
}

/**
 * Hours on young machines by make and model, stacked by cause (Bhavin's stacked cause bars): one bar per make and model,
 * largest total on top (last in the spec), at most 10; one series per cause that has any hours, in the platform's order. A cause saved on
 * this page wins over the printed one. Nothing to draw (no hours at all) gives null.
 */
export function causeBars(
  facts: readonly CauseFact[],
  saved: Readonly<Record<string, OemCause>>,
  words: CauseBarWords,
): BarSpec | null {
  const totals = new Map<string, Record<OemCause, number>>();
  for (const fact of facts) {
    const cause = (fact.ticketId && saved[fact.ticketId]) || fact.cause;
    const row = totals.get(fact.group) ?? { oem: 0, install: 0, ours: 0, undecided: 0 };
    row[cause] += fact.hours;
    totals.set(fact.group, row);
  }
  const sum = (r: Record<OemCause, number>) => OEM_CAUSES.reduce((s, k) => s + r[k], 0);
  const groups = [...totals.entries()]
    .filter(([, r]) => sum(r) > 0)
    .sort((a, b) => sum(b[1]) - sum(a[1]) || a[0].localeCompare(b[0]))
    .slice(0, MOST);
  if (groups.length === 0) return null;
  // A horizontal bar chart draws its first category at the bottom, so the largest goes last to sit on top.
  groups.reverse();
  const round = (n: number) => Math.round(n * 10) / 10;
  const series = OEM_CAUSES.filter((k) => groups.some(([, r]) => r[k] > 0)).map((k) => ({
    name: words.causes[k],
    tone: TONE[k],
    values: groups.map(([, r]) => round(r[k])),
  }));
  return {
    kind: 'bar',
    title: words.title,
    categoryLabel: words.category,
    valueLabel: words.value,
    categories: groups.map(([g]) => g),
    series,
    stacked: true,
    horizontal: true,
  };
}
