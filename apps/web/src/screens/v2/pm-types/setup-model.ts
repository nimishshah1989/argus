import type { TFunction } from 'i18next';
import type { PmSetupMachine, PmSetupMachinePm, PmSetupPut } from '@uptimo/shared/pm-setup';
import { addDays } from '@uptimo/shared';

/**
 * The sums behind the PM setup page (ADR 0278, second addendum). Pure: which machines have a PM, first dates spread over
 * its round, the days that would be too full, and what a save has to send.
 */

/** One machine in the "Machines and dates" list of one PM, as edited. */
export interface MachineDraft {
  id: string;
  code: string;
  cell: string | null;
  on: boolean;
  reason: string;
  /** The next date; empty for a check, for a machine left out and for one nobody has planned. */
  day: string;
  before: PmSetupMachinePm;
}

export const lineOf = (machine: PmSetupMachine, typeId: string | null) =>
  machine.pms.find((pm) => pm.typeId === typeId);

/** The day the calendar holds for it; empty while the day is only worked out, so choosing that very day is a change. */
const heldDay = (pm: PmSetupMachinePm): string => (pm.planned ? (pm.nextOn ?? '') : '');

export const draftsOf = (
  machines: readonly PmSetupMachine[],
  typeId: string | null,
): MachineDraft[] =>
  machines.flatMap((machine) => {
    const before = lineOf(machine, typeId);
    if (!before) return [];
    const { id, code, cell } = machine;
    const [on, reason, day] = [before.active, before.offReason ?? '', heldDay(before)];
    return [{ id, code, cell, on, reason, day, before }];
  });

const isSunday = (day: string): boolean => new Date(`${day}T00:00:00Z`).getUTCDay() === 0;
const working = (day: string): string => (isSunday(day) ? addDays(day, 1) : day);

/**
 * First dates for the machines that have the PM: all on one day, or spread evenly over one round in the order they are
 * listed, so forty machines do not fall due together. A day off moves to the next working day.
 */
export function fillDates(
  drafts: readonly MachineDraft[],
  from: string,
  spreadDays: number | null,
): MachineDraft[] {
  const count = drafts.filter((one) => one.on).length;
  let place = -1;
  return drafts.map((one) => {
    if (!one.on) return one;
    place += 1;
    const shift = spreadDays === null ? 0 : Math.floor((place * spreadDays) / count);
    return { ...one, day: working(addDays(from, shift)) };
  });
}

/** A day that asks for more than one shift of work, or falls on a day off. */
export interface FullDay {
  day: string;
  machines: number;
  minutes: number | null;
  off: boolean;
}

/** Half a shift of one PM's work, or this many machines while nobody has said how long it takes. */
const MINUTES_FULL = 240;
const MACHINES_FULL = 5;

/** The days to warn about: a day off, more than one full PM, or more work than half a shift holds. */
export function fullDays(
  drafts: readonly MachineDraft[],
  pm: { full: boolean; minutes: number | null },
): FullDay[] {
  const counts = new Map<string, number>();
  for (const { on, day } of drafts) if (on && day) counts.set(day, (counts.get(day) ?? 0) + 1);
  return [...counts]
    .map(([day, machines]) => ({
      day,
      machines,
      minutes: pm.minutes === null ? null : pm.minutes * machines,
      off: isSunday(day),
    }))
    .filter(({ machines, minutes, off }) => {
      if (off || pm.full) return off || machines > 1;
      return machines > 1 && (minutes === null ? machines > MACHINES_FULL : minutes > MINUTES_FULL);
    })
    .sort((a, b) => a.day.localeCompare(b.day));
}

type Change = PmSetupPut['machines'][number];

function changeOf(draft: MachineDraft): Change | null {
  const { before, on, day } = draft;
  const reason = draft.reason.trim();
  const change: Change = { machineId: draft.id };
  if (on !== before.active) change.active = on;
  if (!on && reason && (before.active || reason !== before.offReason)) change.offReason = reason;
  if (on && day && day !== heldDay(before)) change.nextOn = day;
  return Object.keys(change).length > 1 ? change : null;
}

export const changesOf = (drafts: readonly MachineDraft[]): Change[] =>
  drafts.map(changeOf).filter((change) => change !== null);

/** The first machine that was just left out and has no reason yet. */
export const needsReason = (drafts: readonly MachineDraft[]): MachineDraft | undefined =>
  drafts.find((one) => !one.on && one.before.active && one.reason.trim() === '');

/** "4 Jan", with the year when it is not this one; "Mon" in front where the weekday helps. */
export function dayText(day: string, today: string, weekday = false): string {
  return new Date(`${day}T00:00:00Z`).toLocaleDateString('en-GB', {
    ...{ day: 'numeric', month: 'short', timeZone: 'UTC' },
    ...(weekday ? { weekday: 'short' } : {}),
    ...(day.slice(0, 4) === today.slice(0, 4) ? {} : { year: 'numeric' }),
  });
}

/** What the overview says of one PM on one machine. */
export function cellText(
  pm: PmSetupMachinePm | undefined,
  at: { today: string; check: boolean },
  t: TFunction,
): string {
  if (!pm) return t('pmsetup.cell.none');
  if (!pm.active)
    return pm.offReason ? t('pmsetup.cell.offWhy', { why: pm.offReason }) : t('pmsetup.cell.off');
  if (at.check) return t('pmsetup.cell.check');
  if (pm.nextOn === null) return t('pmsetup.cell.noDate');
  const day = dayText(pm.nextOn, at.today);
  return pm.planned ? day : t('pmsetup.cell.about', { day });
}
