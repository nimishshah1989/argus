import type { ActorContext } from '@uptimo/domain';
import { canStartPm } from '@uptimo/domain/pm-lifecycle';
import { addDays, type PmCalendarReply } from '@uptimo/shared';
import { daysBetween, movesFor, type PmDate } from '../../pm-dates/model.js';

/**
 * The Desk's PM tab (Nimish, 23 Dec: "all PM work / workflow would initiate from that place"): every planned PM in
 * the order its work goes, each with the one next step this login may take. The rules are the PM dates page's
 * (`movesFor`); this file only sorts the dates into the flow and picks the step.
 */
export const PM_SECTIONS = ['working', 'due', 'waiting', 'agreed', 'done'] as const;
export type PmSection = (typeof PM_SECTIONS)[number];

/** The one button a row offers; `open` opens the date's own page, where every other move lives. */
export type PmStep = 'fill' | 'begin' | 'job' | 'start' | 'confirm' | 'report' | 'open';

/** What a row prints: a planned date, or a PM job closed without one (its id is the job's). */
export type PmRowItem = Pick<
  PmDate,
  'id' | 'machineId' | 'machineCode' | 'cell' | 'planTitle' | 'stage' | 'plannedOn' | 'doneOn'
> &
  Partial<Pick<PmDate, 'typeName'>> & { ticket: { id: string; status: string } | null };

export interface PmRow {
  item: PmRowItem;
  step: PmStep;
  /** Days from today to the planned day: negative when it is past. */
  inDays: number;
  /** Past its last allowed day and not done. */
  late: boolean;
  /** On a coming PM: the first day its job may start (its allowed window opens), else null. */
  startFrom: string | null;
}

/** How long done PMs stay on the tab: their report, PDF and sign-off are still being finished. */
export const DONE_DAYS = 14;

/** The job is open and no work has started on it. */
export const notStarted = (item: Pick<PmRowItem, 'stage' | 'ticket'>): boolean =>
  item.stage === 'in_progress' && item.ticket?.status === 'open';

/** The PM jobs closed without a planned date in the calendar's reply, as done rows (as the calendar shows them). */
export function closedJobs(calendar: PmCalendarReply): PmRowItem[] {
  return calendar.items.flatMap((item) =>
    item.occurrenceId === null && item.stage === 'done' && item.ticketId !== null
      ? [
          {
            id: item.ticketId,
            machineId: item.machineId,
            machineCode: item.machineCode,
            cell: null,
            // A raised PM job's problem reads "PM due: <plan>"; a done row prints the plan alone.
            planTitle: item.title.replace(/^PM due: /, ''),
            stage: 'done' as const,
            plannedOn: item.scheduledOn,
            doneOn: item.scheduledOn,
            ticket: { id: item.ticketId, status: 'closed' },
          },
        ]
      : [],
  );
}

const doneLately = (item: Pick<PmRowItem, 'doneOn'>, today: string): boolean =>
  item.doneOn !== null && item.doneOn >= addDays(today, -DONE_DAYS);

function sectionOf(item: PmDate, actor: ActorContext, today: string): PmSection | null {
  switch (item.stage) {
    case 'in_progress':
      // The job is raised but nobody has pressed Start work: it still has to be started.
      return notStarted(item) ? 'due' : 'working';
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
      return doneLately(item, today) ? 'done' : null;
    default:
      return null;
  }
}

function stepOf(section: PmSection, item: PmDate, actor: ActorContext, today: string): PmStep {
  if (section === 'working') return 'fill';
  if (notStarted(item)) return canStartPm(actor) && actor.personId ? 'begin' : 'job';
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
  closed: readonly PmRowItem[] = [],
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
      startFrom: section === 'agreed' ? addDays(item.plannedOn, -item.toleranceDays) : null,
    });
  }
  for (const item of closed)
    if (doneLately(item, today))
      out.done.push({
        item,
        step: 'report',
        inDays: daysBetween(today, item.plannedOn),
        late: false,
        startFrom: null,
      });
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
