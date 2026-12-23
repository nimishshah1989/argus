import type { TFunction } from 'i18next';
import type { PmChecklistItem } from '@uptimo/shared';
import type { PmDoneBy } from '@uptimo/shared/pm-types';
import { FREQUENCIES } from '../machine/pm-frequency.js';

/**
 * The words and the form of a PM type (ADR 0278). Pure: Settings > PM types and the machine page draw from here, so a
 * frequency and a checklist read the same on both.
 */

/** The steps offered, the machine card's own plus a day: a daily check is the commonest type beside the full PM. */
const STEPS = [{ key: 'day', days: 1 }, ...FREQUENCIES] as const;

/** "Every 7 days" in the plant's words where there is one ("Weekly"), else the number of days. */
export function everyText(days: number | null, t: TFunction): string {
  if (days === null) return t('pmtypes.every.unset');
  const step = STEPS.find((one) => one.days === days);
  if (!step) return t('pmtypes.every.days', { n: days });
  return step.key === 'day' ? t('pmtypes.every.day') : t(`review.upkeep.freq.${step.key}`);
}

export const stepOptions = (t: TFunction): { value: string; label: string }[] =>
  STEPS.map((step) => ({ value: String(step.days), label: everyText(step.days, t) }));

/** Whether a number of days is one of the offered steps; anything else is typed. */
export const isStep = (days: string): boolean => STEPS.some((step) => String(step.days) === days);

/** "45 min", "1 h 30 min"; nothing when nobody has said. */
export function minutesText(minutes: number | null, t: TFunction): string {
  if (minutes === null) return t('pmtypes.minutes.unset');
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  if (h === 0) return t('pmtypes.minutes.m', { m });
  return m === 0 ? t('pmtypes.minutes.h', { h }) : t('pmtypes.minutes.hm', { h, m });
}

/** What the form holds: text as typed, so a half-typed number is never a number. */
export interface TypeDraft {
  name: string;
  categories: string[];
  days: string;
  minutes: string;
  doneBy: PmDoneBy;
  askProduction: boolean;
  /** The points to tick, one per line. */
  points: string;
}

export interface TypeFacts {
  name: string;
  categories?: readonly string[];
  intervalDays: number | null;
  standardMinutes: number | null;
  doneBy: PmDoneBy;
  askProduction: boolean;
  checklist: readonly PmChecklistItem[];
}

const labelOf = (item: PmChecklistItem): string => item.label ?? '';

const NEW_TYPE: TypeFacts = {
  name: '',
  categories: [],
  intervalDays: 7,
  standardMinutes: null,
  doneBy: 'maintenance',
  askProduction: false,
  checklist: [],
};

export function draftOf(type: TypeFacts | null): TypeDraft {
  const from = type ?? NEW_TYPE;
  return {
    name: from.name,
    categories: [...(from.categories ?? [])],
    days: String(from.intervalDays ?? 7),
    minutes: String(from.standardMinutes ?? ''),
    doneBy: from.doneBy,
    askProduction: from.askProduction,
    points: from.checklist
      .filter((item) => item.kind === 'tick')
      .map(labelOf)
      .join('\n'),
  };
}

/**
 * The checklist the lines stand for. A line that was there before keeps its point's id, so a job already being filled in
 * keeps its ticks; measurements are not edited here and stay as they were, after the ticks.
 */
export function checklistOf(
  text: string,
  before: readonly PmChecklistItem[] = [],
): PmChecklistItem[] {
  const lines = text
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean);
  const old = before.filter((item) => item.kind === 'tick');
  const used = new Set(before.map((item) => item.id));
  const kept = new Set<string>();
  let next = 0;
  const freshId = (): string => {
    do next += 1;
    while (used.has(`p${next}`));
    return `p${next}`;
  };
  const ticks = lines.map((label, i): PmChecklistItem => {
    const same = old.find((item) => labelOf(item) === label && !kept.has(item.id));
    if (!same) return { id: freshId(), kind: 'tick', point: i + 1, label };
    kept.add(same.id);
    return { ...same, point: i + 1 };
  });
  return [...ticks, ...before.filter((item) => item.kind === 'reading')];
}

const whole = (text: string, max: number): number | null => {
  const n = Number(text);
  return text.trim() !== '' && Number.isInteger(n) && n >= 1 && n <= max ? n : null;
};
export const daysIn = (text: string): number | null => whole(text, 3650);
export const minutesIn = (text: string): number | null => whole(text, 10_080);

/** The first thing the form still needs, as a word key; null when it can be saved. */
export function missingIn(draft: TypeDraft, forCategories: boolean): MissingKey | null {
  if (draft.name.trim() === '') return 'pmtypes.need.name';
  if (forCategories && draft.categories.length === 0) return 'pmtypes.need.categories';
  if (daysIn(draft.days) === null) return 'pmtypes.need.days';
  if (draft.minutes.trim() !== '' && minutesIn(draft.minutes) === null)
    return 'pmtypes.need.minutes';
  if (draft.points.split('\n').some((line) => line.trim().length > 200))
    return 'pmtypes.need.shorter';
  return null;
}
type MissingKey = `pmtypes.need.${'name' | 'categories' | 'days' | 'minutes' | 'shorter'}`;

/** What is sent: the whole type, so what the form shows is what is stored. */
export function bodyOf(
  draft: TypeDraft,
  before: readonly PmChecklistItem[],
  forCategories: boolean,
): Record<string, unknown> {
  return {
    name: draft.name.trim(),
    ...(forCategories ? { categories: draft.categories } : {}),
    intervalDays: daysIn(draft.days),
    standardMinutes: minutesIn(draft.minutes),
    doneBy: draft.doneBy,
    askProduction: draft.doneBy === 'maintenance' && draft.askProduction,
    checklist: checklistOf(draft.points, before),
  };
}

/** The machine categories a type can be for: the ones the machines have, and any the type already names. */
export function categoriesOf(
  machines: readonly { category: string | null }[],
  chosen: readonly string[],
): { name: string; machines: number }[] {
  const counts = new Map<string, number>(chosen.map((name) => [name, 0]));
  for (const { category } of machines)
    if (category) counts.set(category, (counts.get(category) ?? 0) + 1);
  return [...counts]
    .map(([name, n]) => ({ name, machines: n }))
    .sort((a, b) => b.machines - a.machines || a.name.localeCompare(b.name));
}
