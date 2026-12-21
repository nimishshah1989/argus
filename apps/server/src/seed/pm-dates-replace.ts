import type { PmOccurrenceSource } from '@uptimo/shared';
import type { PmVisit } from './pm-dates.js';

/**
 * The replace mode of `pnpm pm:dates` (ADR 0249): one machine's future dates made to match the file. Pure: the loader
 * applies what this returns. Only a replaceable date changes (proposed or notified, from today on, no job, no people);
 * done history and anything a person has acted on stay, and are listed when the file no longer holds them.
 */

/** A stored date as the plan reads it; `pm/seed.ts` `HeldDate` fits. */
export interface StoredDate {
  id: string;
  plannedOn: string;
  state: string;
  replaceable: boolean;
}

export interface DateMove {
  id: string;
  from: string;
  to: string;
  source: PmOccurrenceSource;
}

export interface MachineReplace {
  /** New dates to insert. */
  add: { plannedOn: string; source: PmOccurrenceSource }[];
  /** Cancelled dates the file holds again: back to proposed. */
  restore: { id: string; plannedOn: string; source: PmOccurrenceSource }[];
  /** A replaceable date moved to a file day it did not hold, paired in date order. */
  move: DateMove[];
  /** Replaceable dates the file no longer holds: cancelled. */
  cancel: { id: string; plannedOn: string }[];
  /** Future dates the file no longer holds that a person has acted on: left as they are. */
  keptActedOn: { plannedOn: string; state: string }[];
}

/** What changes for one machine: `future` is the file's visits from today on. */
export function planMachineReplace(
  held: readonly StoredDate[],
  future: readonly PmVisit[],
  today: string,
): MachineReplace {
  const fileDays = new Map(future.map((visit) => [visit.plannedOn, visit.source]));
  const live = held.filter((date) => date.state !== 'cancelled');
  const liveDays = new Set(live.map((date) => date.plannedOn));
  const cancelledByDay = new Map(
    held.filter((date) => date.state === 'cancelled').map((date) => [date.plannedOn, date.id]),
  );
  const restore: MachineReplace['restore'] = [];
  const missing: { plannedOn: string; source: PmOccurrenceSource }[] = [];
  for (const [plannedOn, source] of [...fileDays].sort(([a], [b]) => a.localeCompare(b))) {
    if (liveDays.has(plannedOn)) continue;
    const cancelled = cancelledByDay.get(plannedOn);
    if (cancelled) restore.push({ id: cancelled, plannedOn, source });
    else missing.push({ plannedOn, source });
  }
  const gone = live.filter((date) => date.plannedOn >= today && !fileDays.has(date.plannedOn));
  const loose = gone.filter((date) => date.replaceable);
  const pairs = Math.min(loose.length, missing.length);
  return {
    add: missing.slice(pairs),
    restore,
    move: loose.slice(0, pairs).map((date, i) => ({
      id: date.id,
      from: date.plannedOn,
      to: missing[i]!.plannedOn,
      source: missing[i]!.source,
    })),
    cancel: loose.slice(pairs).map((date) => ({ id: date.id, plannedOn: date.plannedOn })),
    keptActedOn: gone
      .filter((date) => !date.replaceable)
      .map((date) => ({ plannedOn: date.plannedOn, state: date.state })),
  };
}

/** The dry run's diff line for one machine, or null when nothing changes. Machine codes and days only. */
export function replaceLine(machine: string, plan: MachineReplace): string | null {
  const parts = [
    ...plan.move.map((m) => `moved ${m.from} -> ${m.to}`),
    ...plan.add.map((a) => `added ${a.plannedOn}`),
    ...plan.restore.map((r) => `restored ${r.plannedOn}`),
    ...plan.cancel.map((c) => `removed ${c.plannedOn}`),
    ...plan.keptActedOn.map((k) => `kept ${k.plannedOn} (${k.state}, not in file)`),
  ];
  return parts.length === 0 ? null : `  ${machine}: ${parts.join('; ')}`;
}
