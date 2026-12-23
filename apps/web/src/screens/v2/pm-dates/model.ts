import { addDays, type PmOccurrenceCommand, type PmOccurrenceReply } from '@uptimo/shared';
import type { ActorContext } from '@uptimo/domain';
import { canAnswerPm, canPlanPm, canStartPm } from '@uptimo/domain/pm-lifecycle';
import type { FigureData } from '../../../ui/v2/figure-tile.js';
import { levelOf, type HeatMatrixData } from '../../../ui/v2/domain/heat-matrix.js';
import type { Translate } from '../figures/read.js';
import { pmStageKey } from '../pm-phase.js';

/**
 * The PM dates screen as pure rules (ADR 0095 on screen): which list a date sits in, what the signed-in login may do
 * with it, what needs that login now, and the next-best days to offer when a date has to move. Nothing here reads a
 * clock: the server's `today` comes in.
 */

export type PmDate = PmOccurrenceReply;

/** The lists, in the order a date walks through them. `mine` is what this login has to act on now. */
export const VIEWS = ['mine', 'waiting', 'agreed', 'locked', 'running', 'closed'] as const;
export type View = (typeof VIEWS)[number];

const DAY = 86_400_000;
/** Whole days from `a` to `b` (negative when `b` is earlier). */
export const daysBetween = (a: string, b: string): number =>
  Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / DAY);

/** The names a plan's rhythm goes by, each with the day intervals it covers (the loaded plans use median gaps). */
const RHYTHMS: readonly { key: string; from: number; to: number }[] = [
  { key: 'week', from: 6, to: 8 },
  { key: 'fortnight', from: 13, to: 16 },
  { key: 'month', from: 28, to: 31 },
  { key: 'twoMonths', from: 56, to: 62 },
  { key: 'quarter', from: 84, to: 95 },
  { key: 'half', from: 175, to: 190 },
  { key: 'year', from: 360, to: 370 },
];

/**
 * How often a plan comes round, as words: a named rhythm (`pmdates.often.quarter`) when the interval is one, else
 * "every n d"; `none` when the plan has no day interval. `n` is the interval itself, for the line under it.
 */
export function oftenOf(intervalDays: number | null): { key: string; n: number | null } {
  if (intervalDays === null) return { key: 'pmdates.often.none', n: null };
  const named = RHYTHMS.find((r) => intervalDays >= r.from && intervalDays <= r.to);
  return { key: `pmdates.often.${named?.key ?? 'days'}`, n: intervalDays };
}

/** Which list a date sits in, from the stage the server derived. */
export function listOf(item: PmDate): Exclude<View, 'mine'> {
  switch (item.stage) {
    case 'proposed':
    case 'notified':
      return 'waiting';
    case 'confirmed':
      return 'agreed';
    case 'locked':
    case 'assigned':
      return 'locked';
    case 'in_progress':
      return 'running';
    default:
      return 'closed';
  }
}

/** What a login may press on one date. The server checks again under its row lock; this only hides dead buttons. */
export type Move = PmOccurrenceCommand | 'people';

/** Who reads the list, and the server's day and notice window. */
export interface Scope {
  actor: ActorContext;
  today: string;
  noticeDays: number;
}

const beforeLock = (item: PmDate): boolean =>
  item.state === 'proposed' || item.state === 'notified' || item.state === 'confirmed';

/** Production has not agreed the day yet. */
const unagreed = (item: PmDate): boolean => beforeLock(item) && item.state !== 'confirmed';

/** Production's answer: agree the day, or name another (ADR 0095 point 2). */
function productionMoves(item: PmDate, actor: ActorContext): Move[] {
  if (!beforeLock(item) || item.direct) return [];
  // The maintenance head may confirm a date too (Bhaven PM12); they move a date rather than propose one.
  if (!canAnswerPm(actor, item.cell))
    return canPlanPm(actor) && item.state !== 'confirmed' ? ['confirm'] : [];
  return item.state === 'confirmed' ? ['propose-date'] : ['confirm', 'propose-date'];
}

/** Maintenance planning: lock, people, move, unlock. */
function planMoves(item: PmDate, actor: ActorContext): Move[] {
  if (!canPlanPm(actor)) return [];
  const moves: Move[] = [];
  if (item.state === 'confirmed') moves.push('lock');
  if (item.state === 'confirmed' || item.state === 'locked') moves.push('people');
  // Production is not asked about this PM type (ADR 0278): its date moves while locked, and there is nothing to unlock.
  if (beforeLock(item) || (item.direct && !item.ticket)) moves.push('move');
  if (item.state === 'locked' && !item.ticket && !item.direct) moves.push('unlock');
  return moves;
}

/** A start by hand: a confirmed or locked date with no job, from its day less the plan's tolerance. */
function canStartNow(item: PmDate, actor: ActorContext, today: string): boolean {
  return (
    canStartPm(actor) &&
    (item.state === 'confirmed' || item.state === 'locked') &&
    !item.ticket &&
    today >= addDays(item.plannedOn, -item.toleranceDays)
  );
}

export function movesFor(item: PmDate, actor: ActorContext, today: string): Move[] {
  const list = listOf(item);
  if (list === 'closed' || list === 'running') return [];
  return [
    ...productionMoves(item, actor),
    ...planMoves(item, actor),
    ...(canStartNow(item, actor, today) ? (['start'] as const) : []),
    ...(canPlanPm(actor) && !item.ticket ? (['cancel'] as const) : []),
  ];
}

/**
 * True when this login has to act on the date now: production on a date it has been asked about, maintenance on a
 * date production agreed (lock it, put people on it) or one nobody answered that is close, anyone who starts on a
 * date whose day has come.
 */
export function needsMe(item: PmDate, scope: Scope): boolean {
  const moves = movesFor(item, scope.actor, scope.today);
  const ahead = daysBetween(scope.today, item.plannedOn);
  // Confirming is production's job; the maintenance head may, but is not asked to (PM12).
  const answers = moves.includes('confirm') && !canPlanPm(scope.actor);
  if (answers && (item.state === 'notified' || ahead <= scope.noticeDays)) return true;
  if (moves.includes('lock')) return true;
  if (moves.includes('people') && item.assignments.length === 0) return true;
  if (moves.includes('move') && unagreed(item) && ahead <= 2) return true;
  return moves.includes('start') && item.plannedOn <= scope.today;
}

/** The rows of one list, soonest first; the closed list newest first. */
export function rowsOf(items: readonly PmDate[], view: View, scope: Scope): PmDate[] {
  const rows = items.filter((item) =>
    view === 'mine' ? needsMe(item, scope) : listOf(item) === view,
  );
  const order = view === 'closed' ? -1 : 1;
  return rows.sort(
    (a, b) =>
      order * a.plannedOn.localeCompare(b.plannedOn) || a.machineCode.localeCompare(b.machineCode),
  );
}

export function countsOf(items: readonly PmDate[], scope: Scope): Record<View, number> {
  const counts = Object.fromEntries(VIEWS.map((v) => [v, 0])) as Record<View, number>;
  for (const item of items) {
    counts[listOf(item)] += 1;
    if (needsMe(item, scope)) counts.mine += 1;
  }
  return counts;
}

/** The opening view: what needs this login when anything does, else what waits for production. */
export const firstView = (counts: Record<View, number>): View =>
  counts.mine > 0 ? 'mine' : counts.waiting > 0 ? 'waiting' : 'locked';

/** The headline numbers: issues first (Nimish, 13 Dec: show where the issues lie, then the detail). */
export interface Headline {
  /** Open dates in the notice window. */
  soon: number;
  /** Of those, not yet agreed by production. */
  unanswered: number;
  /** Agreed but nobody put on them. */
  noPeople: number;
  /** Missed in the last 30 days. */
  missed: number;
}

/** The four headline cards; each one opens exactly the rows it counts (Bhaven PM2). */
export const CARDS = ['soon', 'unanswered', 'noPeople', 'missed'] as const;
export type Card = (typeof CARDS)[number];
/** Where a card's rows are drawn on the page: the card's link ends in this anchor. */
export const LIST_ANCHOR = 'pm-list';

/** The rows behind one headline card, in the order the list shows them (missed: newest first). */
export function cardRowsOf(
  items: readonly PmDate[],
  card: Card,
  today: string,
  noticeDays: number,
): PmDate[] {
  const soon = items.filter((i) => {
    const d = daysBetween(today, i.plannedOn);
    return d >= 0 && d <= noticeDays && listOf(i) !== 'closed';
  });
  const rows =
    card === 'soon'
      ? soon
      : card === 'unanswered'
        ? soon.filter((i) => listOf(i) === 'waiting')
        : card === 'noPeople'
          ? soon.filter(
              (i) =>
                (i.state === 'locked' || i.state === 'confirmed') &&
                i.assignments.length === 0 &&
                !i.ticket,
            )
          : items.filter((i) => i.state === 'missed' && daysBetween(i.plannedOn, today) <= 30);
  const order = card === 'missed' ? -1 : 1;
  return [...rows].sort(
    (a, b) =>
      order * a.plannedOn.localeCompare(b.plannedOn) || a.machineCode.localeCompare(b.machineCode),
  );
}

export function headlineOf(items: readonly PmDate[], today: string, noticeDays: number): Headline {
  const n = (card: Card) => cardRowsOf(items, card, today, noticeDays).length;
  return {
    soon: n('soon'),
    unanswered: n('unanswered'),
    noPeople: n('noPeople'),
    missed: n('missed'),
  };
}

/** How far away a date is, for the Day column: 0 today, positive ahead, negative behind. */
export const dueIn = (item: PmDate, today: string): number => daysBetween(today, item.plannedOn);

/** The signed-in login as the PM rules read it. */
export function actorOf(me: {
  id: string;
  role: string;
  shared: boolean;
  actingPersonId: string;
  cell?: string | null;
  grants?: readonly string[];
}): ActorContext {
  return {
    role: me.role as ActorContext['role'],
    loginId: me.id,
    personId: me.actingPersonId || null,
    shared: me.shared,
    cell: me.cell ?? null,
    grants: me.grants ?? null,
  };
}

/** The lead figures as tiles, number first; each opens its own list on this page. */
export function figuresOf(
  reply: { items: readonly PmDate[]; today: string; noticeDays: number },
  t: Translate,
): FigureData[] {
  const h = headlineOf(reply.items, reply.today, reply.noticeDays);
  const tile = (id: Card, value: number, status: FigureData['status']): FigureData => ({
    id: `pm-dates.${id}`,
    label: t(`pmdates.fig.${id}`),
    value: String(value),
    sub: t(`pmdates.fig.${id}.sub`, { days: reply.noticeDays }),
    status,
    link: { href: `${PM_DATES_HREF}?card=${id}#${LIST_ANCHOR}`, label: t('pmdates.card.show') },
  });
  return [
    tile('soon', h.soon, 'neutral'),
    tile('unanswered', h.unanswered, h.unanswered > 0 ? 'watch' : 'good'),
    tile('noPeople', h.noPeople, h.noPeople > 0 ? 'watch' : 'good'),
    tile('missed', h.missed, h.missed > 0 ? 'bad' : 'good'),
  ];
}

export const PM_DATES_HREF = '/analytics/pm-dates';
const WEEKS = 6;
const WEEKDAYS = 6;

/** Monday of the week a day falls in. */
export const mondayOf = (day: string): string =>
  addDays(day, -((new Date(`${day}T00:00:00Z`).getUTCDay() + 6) % 7));

/**
 * Where the PM load piles up: the next six weeks as rows, Monday to Saturday as columns, each cell the open PM dates
 * that day, tinted by weight. The plain columns are the week's total and how many production has not agreed.
 */
export function loadMatrix(
  items: readonly PmDate[],
  today: string,
  t: Translate,
  dayWords: (day: string) => string,
): HeatMatrixData {
  const first = mondayOf(today);
  const open = items.filter((i) => listOf(i) !== 'closed');
  const on = (day: string) => open.filter((i) => i.plannedOn === day);
  const counts = Array.from(
    { length: WEEKS * WEEKDAYS },
    (_, n) => on(addDays(first, Math.floor(n / WEEKDAYS) * 7 + (n % WEEKDAYS))).length,
  );
  const max = Math.max(0, ...counts);
  const rows = Array.from({ length: WEEKS }, (_, w) => {
    const monday = addDays(first, w * 7);
    const days = Array.from({ length: WEEKDAYS }, (_, d) => addDays(monday, d));
    const week = days.flatMap(on);
    return {
      head: t('pmdates.load.week', { day: dayWords(monday) }),
      cells: days.map((day) => {
        const here = on(day);
        const waiting = here.filter((i) => listOf(i) === 'waiting').length;
        return {
          text: here.length ? String(here.length) : '–',
          level: here.length ? levelOf(here.length, 0, max) : null,
          // the hover names the machines that day, each with where its date stands (Bhaven PM5)
          name: [
            t('pmdates.load.cell', { day: dayWords(day), n: here.length, waiting }),
            ...[...here]
              .sort((a, b) => a.machineCode.localeCompare(b.machineCode))
              .map((i) =>
                t('pmdates.load.machine', {
                  machine: i.machineCode,
                  stage: t(pmStageKey(i.stage, i.ticket?.status)),
                }),
              ),
          ].join('\n'),
        };
      }),
      plain: [String(week.length), String(week.filter((i) => listOf(i) === 'waiting').length)],
    };
  });
  return {
    id: 'pm-dates.load',
    title: t('pmdates.load.title'),
    header: {
      first: t('pmdates.load.weekOf'),
      cells: Array.from({ length: WEEKDAYS }, (_, d) => t(`pmdates.load.wd${d}`)),
      plain: [t('pmdates.load.total'), t('pmdates.load.waiting')],
    },
    rows,
    // Every weekday stays, a day with no PM included (the demo tester, 22 Dec).
    calendar: true,
  };
}
