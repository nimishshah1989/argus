import type { PmOccurrenceSource } from '@uptimo/shared';

/**
 * The PM dates of Bhavin's export ("PM Plan" tab, form CE-MTN-F-02) as one plan per machine with its dated visits
 * (ADR 0095). Pure: the loader (`pm-dates-load.ts`) writes what this returns.
 */

/** One row of the tab, as `readTable(grids, 'pmPlan')` gives it. */
export interface PmDateRow {
  machine: string;
  planDate: string;
  source: string;
  recordId: string;
  doneDate: string;
  /** ADR 0099: his Target date, Machine shift ("yes") and Routine ("yes"); absent in files from before them. */
  targetDate?: string;
  machineShift?: string;
  routine?: string;
}

export interface PmVisit {
  plannedOn: string;
  source: PmOccurrenceSource;
  doneOn: string | null;
  /** Done when the sheet marks it done; a past day without that is missed; a day from today on is proposed. */
  state: 'done' | 'missed' | 'proposed';
  /** The sheet's facts of the date (ADR 0099); absent reads as none. */
  targetOn?: string | null;
  machineShift?: boolean;
  routine?: boolean;
}

export interface PmMachinePlan {
  machine: string;
  /** Median days between planned visits; null with one visit (the old generator then leaves the machine alone). */
  intervalDays: number | null;
  lastDoneOn: string | null;
  visits: PmVisit[];
}

/**
 * `all` (Nimish's choice, 15 Dec): every date loads, and a past date the sheet does not mark done loads as missed.
 * `done`: a past date loads only when it is marked done.
 */
export type PastRule = 'done' | 'all';

export interface PmDatesPlan {
  plans: PmMachinePlan[];
  /** Rows not loaded, by reason (counts only: the report never prints a name). */
  skipped: { badDate: number; pastNotDone: number; duplicate: number; noMachine: number };
}

const ISO_DAY = /^\d{4}-\d{2}-\d{2}$/;
const DAY_MS = 86_400_000;

/** His tool's sources onto ADR 0082's: his "auto" is a date the tool suggested. */
export function sourceOf(value: string): PmOccurrenceSource {
  const v = value.trim().toLowerCase();
  if (v === 'auto') return 'suggested';
  if (v === 'plan' || v === 'rule' || v === 'manual') return v;
  return 'plan';
}

function median(values: number[]): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.floor((sorted.length - 1) / 2)] ?? null;
}

const yes = (value: string | undefined): boolean => value?.trim().toLowerCase() === 'yes';
const dayOrNull = (value: string | undefined): string | null => {
  const day = value?.trim() ?? '';
  return ISO_DAY.test(day) ? day : null;
};

const gap = (a: string, b: string): number => Math.round((Date.parse(b) - Date.parse(a)) / DAY_MS);

type Skipped = PmDatesPlan['skipped'];

/** A row's machine and day, or the reason it is not loaded. */
function readRow(
  row: PmDateRow,
): { machine: string; day: string; done: string | null } | keyof Skipped {
  const machine = row.machine.trim();
  const day = row.planDate.trim();
  if (!machine) return 'noMachine';
  if (!ISO_DAY.test(day)) return 'badDate';
  const doneText = row.doneDate.trim();
  return { machine, day, done: ISO_DAY.test(doneText) ? doneText : null };
}

function toPlan(
  machine: string,
  visits: Map<string, PmVisit>,
  allDays: Set<string>,
): PmMachinePlan {
  const days = [...allDays].sort();
  const gaps = days.slice(1).map((day, i) => gap(days[i]!, day));
  const sorted = [...visits.values()].sort((a, b) => a.plannedOn.localeCompare(b.plannedOn));
  const done = sorted.flatMap((v) => (v.doneOn ? [v.doneOn] : [])).sort();
  return {
    machine,
    intervalDays: median(gaps.filter((g) => g > 0)),
    lastDoneOn: done.at(-1) ?? null,
    visits: sorted,
  };
}

/** Groups the rows by machine, keeps the dates the rule allows, and works out each machine's interval. */
export function mapPmDates(
  rows: readonly PmDateRow[],
  options: { today: string; past: PastRule },
): PmDatesPlan {
  const skipped: Skipped = { badDate: 0, pastNotDone: 0, duplicate: 0, noMachine: 0 };
  const byMachine = new Map<string, Map<string, PmVisit>>();
  const allDays = new Map<string, Set<string>>();
  for (const raw of rows) {
    const read = readRow(raw);
    if (typeof read === 'string') {
      skipped[read] += 1;
      continue;
    }
    const { machine, day, done } = read;
    // The interval reads every planned day of the machine, loaded or not: it is the plan's own rhythm.
    allDays.set(machine, (allDays.get(machine) ?? new Set()).add(day));
    if (day < options.today && done === null && options.past === 'done') {
      skipped.pastNotDone += 1;
      continue;
    }
    const visits = byMachine.get(machine) ?? new Map<string, PmVisit>();
    byMachine.set(machine, visits);
    if (visits.has(day)) {
      skipped.duplicate += 1;
      continue;
    }
    const state = done ? 'done' : day < options.today ? 'missed' : 'proposed';
    visits.set(day, {
      plannedOn: day,
      source: sourceOf(raw.source),
      doneOn: done,
      state,
      targetOn: dayOrNull(raw.targetDate),
      machineShift: yes(raw.machineShift),
      routine: yes(raw.routine),
    });
  }
  return {
    plans: [...byMachine.entries()]
      .map(([machine, visits]) => toPlan(machine, visits, allDays.get(machine) ?? new Set()))
      .sort((a, b) => a.machine.localeCompare(b.machine)),
    skipped,
  };
}
