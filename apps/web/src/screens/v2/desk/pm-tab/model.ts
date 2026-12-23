import type { ActorContext } from '@uptimo/domain';
import { addDays } from '@uptimo/shared';
import { daysBetween, movesFor, type PmDate } from '../../pm-dates/model.js';

/**
 * The Desk's PM tab (Nimish, 23 Dec: "all PM work / workflow would initiate from that place"): every planned PM in
 * the order its work goes, each with the one next step this login may take. The rules are the PM dates page's
 * (`movesFor`); this file only sorts the dates into the flow and picks the step.
 */
export const PM_SECTIONS = ['working', 'due', 'waiting', 'agreed', 'done'] as const;
export type PmSection = (typeof PM_SECTIONS)[number];

/** The one button a row offers; `open` opens the date's own page, where every other move lives. */
export type PmStep = 'fill' | 'start' | 'confirm' | 'report' | 'open';

export interface PmRow {
  item: PmDate;
  step: PmStep;
  /** Days from today to the planned day: negative when it is past. */
  inDays: number;
  /** Past its last allowed day and not done. */
  late: boolean;
}

/** How long done PMs stay on the tab: their report, PDF and sign-off are still being finished. */
export const DONE_DAYS = 14;

function sectionOf(item: PmDate, actor: ActorContext, today: string): PmSection | null {
  switch (item.stage) {
    case 'in_progress':
      return 'working';
    case 'proposed':
    case 'notified':
      return 'waiting';
    case 'confirmed':
    case 'locked':
    case 'assigned':
      return movesFor(item, actor, today).includes('start') || item.plannedOn <= today
        ? 'due'
        : 'agreed';
    case 'done':
      return item.doneOn !== null && item.doneOn >= addDays(today, -DONE_DAYS) ? 'done' : null;
    default:
      return null;
  }
}

function stepOf(section: PmSection, item: PmDate, actor: ActorContext, today: string): PmStep {
  if (section === 'working') return 'fill';
  if (section === 'done') return 'report';
  const moves = movesFor(item, actor, today);
  if (moves.includes('start')) return 'start';
  if (moves.includes('confirm')) return 'confirm';
  return 'open';
}

/** The tab's sections in flow order, each soonest first (done: newest first). Empty sections are kept. */
export function pmTabOf(
  items: readonly PmDate[],
  actor: ActorContext,
  today: string,
): Record<PmSection, PmRow[]> {
  const out = Object.fromEntries(PM_SECTIONS.map((s) => [s, [] as PmRow[]])) as Record<
    PmSection,
    PmRow[]
  >;
  for (const item of items) {
    const section = sectionOf(item, actor, today);
    if (section === null) continue;
    out[section].push({
      item,
      step: stepOf(section, item, actor, today),
      inDays: daysBetween(today, item.plannedOn),
      late: section !== 'done' && addDays(item.plannedOn, item.toleranceDays) < today,
    });
  }
  for (const section of PM_SECTIONS)
    out[section].sort((a, b) =>
      section === 'done'
        ? (b.item.doneOn ?? '').localeCompare(a.item.doneOn ?? '')
        : a.item.plannedOn.localeCompare(b.item.plannedOn) ||
          a.item.machineCode.localeCompare(b.item.machineCode, 'en', { numeric: true }),
    );
  return out;
}

/** Sunday is no PM day (R4): the add form refuses it before the server does. */
export const isSunday = (day: string): boolean => new Date(`${day}T00:00:00Z`).getUTCDay() === 0;
