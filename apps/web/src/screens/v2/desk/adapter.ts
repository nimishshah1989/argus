import { TASK_CHANNEL, type PlantTaskItem } from '@uptimo/shared';
import { categoryLabel } from '../plant-tasks/model.js';
import type { TFunction } from 'i18next';
import { taskState } from '@uptimo/shared/tasks';
import type { Ticket } from '../../../api.js';
import { actorFrom, quickSpec } from '../../../components/actionSpecs.js';
import {
  formatDateTime,
  formatMinutes,
  machineLabel,
  peopleNames,
} from '../../../components/format.js';
import type { TakeawayData } from '../../../ui/v2/takeaway.js';
import {
  breakdownCount,
  downNow,
  notStarted,
  openCounts,
  pausedBreakdowns,
  pendingTasks,
  workRequests,
} from '../../desk/openLists.js';
import { tagOf } from '../insight.js';
import { plantToday } from './model.js';
import type {
  CountTile,
  OpenCard,
  OpenInput,
  OpenModel,
  ReportCard,
  Segment,
  TaskCard,
} from './model.js';

const DAY_MS = 86_400_000;

/** `2026-11-27` as "27 Nov", read as a calendar date so no time zone moves it. */
const dayLabel = (on: string): string =>
  new Date(`${on}T00:00:00Z`).toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'short',
    timeZone: 'UTC',
  });

type Ctx = {
  t: TFunction;
  names: Record<string, string>;
  reasons: Record<string, string>;
  machineOf: (ticket: Ticket) => string;
};

const TILES: [CountTile['id'], CountTile['tone']][] = [
  ['down', 'danger'],
  ['waiting', 'hold'],
  ['support', 'warning'],
  ['running', 'ok'],
];

/** Distinct leads of working or paused tickets (v1 `Board.tsx` `teamNowCount`), said as the Team now link. */
function teamNowText(open: Ticket[], t: TFunction): string {
  const leads = new Set(
    open
      .filter((x) => (x.status === 'working' || x.status === 'waiting') && x.leadPersonId)
      .map((x) => x.leadPersonId),
  ).size;
  return t(`deskLists.teamNow.${leads === 0 ? 'none' : leads === 1 ? 'one' : 'many'}`, {
    count: leads,
  });
}

/** Breakdowns verdict: the longest-down stopped machine against the average of the not-started stopped ones. */
function breakdownsLine(stopped: OpenCard[], now: string, t: TFunction): TakeawayData | null {
  const downOf = (c: OpenCard) => downNow(c.ticket, now);
  const top = stopped.reduce<OpenCard | undefined>(
    (a, b) => (a && downOf(a) >= downOf(b) ? a : b),
    undefined,
  );
  if (!top) return null;
  top.longest = true;
  const avg = stopped.reduce((sum, c) => sum + downOf(c), 0) / stopped.length;
  const key =
    stopped.length > 1 && avg > 0
      ? 'deskLists.takeaway.breakdowns'
      : 'deskLists.takeaway.breakdownsOne';
  return {
    text: t(key, {
      machine: top.machine,
      time: formatMinutes(downOf(top)),
      n: Math.round(downOf(top) / avg),
      avg: formatMinutes(avg),
    }),
    tone: 'loss',
    tag: tagOf('loss', (k) => t(k)),
    outlier: top.ticket.ref,
  };
}

function taskCards(
  pending: Ticket[],
  today: string,
  { t, names, reasons, machineOf }: Ctx,
): TaskCard[] {
  return pending.map((ticket) => {
    const state = taskState(ticket, today);
    const reason = ticket.taskReason ? (reasons[ticket.taskReason] ?? ticket.taskReason) : '';
    const expected = ticket.taskExpectedOn
      ? t('tasks.expected', { date: ticket.taskExpectedOn })
      : '';
    const who = ticket.reportedByPersonId ? names[ticket.reportedByPersonId] : undefined;
    return {
      ticket,
      machine: machineOf(ticket),
      state,
      overdue: state === 'overdue',
      line: [reason, expected].filter(Boolean).join(' · '),
      meta: who ? t('tasks.leftBy', { who }) : t('tasks.thisTask'),
    };
  });
}

/** Tasks verdict: the earliest expected task, its date, days from the plant's today. */
function tasksLine(cards: TaskCard[], today: string, t: TFunction): TakeawayData | null {
  const first = cards.find((c) => c.ticket.taskExpectedOn);
  const on = first?.ticket.taskExpectedOn;
  if (!first || !on) return null;
  const days = Math.round((Date.parse(on) - Date.parse(today)) / DAY_MS);
  const tone = days < 0 ? 'risk' : 'neutral';
  return {
    text: t(days < 0 ? 'deskLists.takeaway.tasksLate' : 'deskLists.takeaway.tasks', {
      machine: first.machine,
      date: dayLabel(on),
      days: Math.abs(days),
    }),
    tone,
    tag: tagOf(tone, (k) => t(k)),
    outlier: first.ticket.ref,
  };
}

function reportCards(tickets: Ticket[], { t, names, machineOf }: Ctx): ReportCard[] {
  return tickets.map((ticket) => {
    const at = ticket.closedAt ? formatDateTime(ticket.closedAt) : '';
    const who = ticket.closedByPersonId ? names[ticket.closedByPersonId] : undefined;
    return {
      ticket,
      machine: machineOf(ticket),
      meta: who ? t('deskLists.closedBy', { at, who }) : t('deskLists.closed', { at }),
    };
  });
}

function segmentsOf(counts: Record<Segment, number>, segment: Segment, t: TFunction) {
  return (['breakdowns', 'tasks', 'work'] as const).map((id) => ({
    id,
    label: t(`deskLists.tab.${id}`, { count: counts[id] }),
    pressed: id === segment,
  }));
}

function countTiles(counts: Record<CountTile['id'], number>, filter: string, t: TFunction) {
  return TILES.map(([id, tone]) => ({
    id,
    label: t(`deskLists.chip.${id}`),
    value: counts[id],
    tone,
    pressed: filter === id,
  }));
}

function needsReportBlock(reports: ReportCard[], t: TFunction): OpenModel['needsReport'] {
  if (!reports.length) return null;
  return {
    heading: t('deskLists.needsReport', { count: reports.length }),
    hint: t('deskLists.needsReport.hint'),
    cards: reports,
  };
}

function wordsOf(t: TFunction): OpenModel['words'] {
  return {
    longest: t('deskLists.longest'),
    pickTicket: t('deskWide.pickTicket'),
    ticketPane: t('deskWide.ticket'),
    fillReport: t('deskLists.fillReport'),
    chips: t('deskLists.chips'),
    segments: t('deskLists.segments'),
    waiting: t('deskLists.chip.waiting'),
    needsReport: t('desk.needsReport'),
    workKinds: t('ptask.chip.label'),
  };
}

function showingText(filter: string, t: TFunction): string | null {
  if (!filter || filter === 'running') return null;
  return t('deskLists.showing', { what: t(`deskLists.filter.${filter}`) });
}

function breakdownsBlock(
  start: OpenCard[],
  paused: OpenCard[],
  t: TFunction,
): OpenModel['breakdowns'] {
  return {
    hint: t('deskLists.hint.start'),
    empty: t('deskLists.empty.start'),
    cards: start,
    paused: paused.length
      ? { heading: t('deskLists.pausedSection', { count: paused.length }), cards: paused }
      : null,
  };
}

/**
 * A plant task's own two lines: "Plant task · By 11:00" and "Assigned to …". When the card's head already says "Plant
 * task" (no place or category to head it), the kind line keeps only the time, so it is not said twice (1 Jan polish).
 */
function taskLines(
  item: PlantTaskItem | undefined,
  t: TFunction,
  headed: boolean,
): { kind: string; who: string } {
  const due = item?.dueTime ? t('ptask.today.due', { time: item.dueTime }) : '';
  const kind = headed ? '' : t('ptask.kind');
  return {
    kind: [kind, due].filter(Boolean).join(' · '),
    who: item?.assigneeName ? t('ptask.assignedTo', { name: item.assigneeName }) : '',
  };
}

/** A plant task's card (ADR 0450): where it is done in place of a machine, its category pill and repeat mark. */
function withTask(
  c: OpenCard,
  items: ReadonlyMap<string, PlantTaskItem>,
  input: OpenInput,
  t: TFunction,
): OpenCard {
  if (c.ticket.raisedChannel !== TASK_CHANNEL) return { ...c, task: null };
  const item = items.get(c.ticket.id);
  const category = categoryLabel(input.config, item?.category ?? null);
  // Where it is done heads the card in place of a machine; a task with no place or category is headed "Plant task".
  const where = item?.location || category;
  return {
    ...c,
    machine: where || t('ptask.kind'),
    task: {
      category,
      repeats: item?.repeats ?? false,
      late: item?.late ?? false,
      ...taskLines(item, t, !where),
    },
  };
}

/** The Work card: plant tasks and work requests in one list, with All / Plant tasks / Requests once a task is open. */
function workCards(cards: OpenCard[], input: OpenInput, ctx: Ctx): OpenModel['work'] {
  const { t } = ctx;
  const items = new Map(
    (input.tasks ?? []).flatMap((i) => (i.ticketId ? [[i.ticketId, i] as const] : [])),
  );
  const all = cards.map((c) => withTask(c, items, input, t));
  const tasks = all.filter((c) => c.task);
  // With no task open the chips are hidden, so a remembered Plant tasks or Requests choice must not hide the list.
  const kind = tasks.length > 0 ? (input.workKind ?? 'all') : 'all';
  const shown = kind === 'tasks' ? tasks : kind === 'requests' ? all.filter((c) => !c.task) : all;
  const chips =
    tasks.length > 0
      ? (['all', 'tasks', 'requests'] as const).map((id) => ({
          id,
          label: `${t(`ptask.chip.${id}`)} ${id === 'all' ? all.length : id === 'tasks' ? tasks.length : all.length - tasks.length}`,
          pressed: id === kind,
        }))
      : null;
  return {
    hint: t('deskLists.hint.work'),
    empty: t('deskLists.empty.work'),
    cards: shown,
    chips,
    seeAll: t('ptask.seeAll'),
  };
}

/**
 * The Open screen from the `/state`, `/config` and `/auth/me` replies. Lists and counts come from v1's
 * `screens/desk/openLists.ts` (kept, imported); cards' quick button from `components/actionSpecs.ts` `quickSpec`;
 * task "today" from `plantToday` in the plant's time zone; the two takeaways are computed here.
 */
export function openModel(input: OpenInput, t: TFunction): OpenModel {
  const { state, config, me, filter, segment } = input;
  const open = state.open;
  const machines = config?.machines ?? [];
  const names = peopleNames(config?.people);
  const actor = me ? actorFrom(me) : null;
  const ctx: Ctx = {
    t,
    names,
    reasons: Object.fromEntries((config?.lists.task_reason ?? []).map((r) => [r.code, r.label])),
    machineOf: (ticket) => machineLabel(ticket, machines),
  };
  const card = (ticket: Ticket): OpenCard => ({
    ticket,
    machine: ctx.machineOf(ticket),
    quick: actor ? quickSpec(ticket, actor) : null,
    longest: false,
  });

  const counts = openCounts(open, machines);
  const breakdownTotal = breakdownCount(open);
  const start = notStarted(open, filter).map(card);
  const breakdownsTakeaway = breakdownsLine(
    start.filter((c) => c.ticket.kind === 'stopped'),
    state.now,
    t,
  );
  const paused = pausedBreakdowns(open, filter).map(card);
  const today = plantToday(config?.timeZone ?? 'UTC', new Date(state.now));
  const pending = pendingTasks(open);
  const tasks = taskCards(pending, today, ctx);
  const reports = reportCards(state.needReport, ctx);
  const work = workRequests(open);
  const workBlock = workCards(work.map(card), input, ctx);

  return {
    badge: breakdownTotal,
    counts: countTiles(counts, filter, t),
    fleet: machines.length,
    showing: showingText(filter, t),
    teamNow: teamNowText(open, t),
    segment,
    segments: segmentsOf(
      { breakdowns: breakdownTotal, tasks: pending.length, work: work.length },
      segment,
      t,
    ),
    breakdowns: breakdownsBlock(start, paused, t),
    tasks: { hint: t('tasks.tabHint'), empty: t('tasks.tabEmpty'), cards: tasks },
    work: workBlock,
    needsReport: needsReportBlock(reports, t),
    takeaways: { 'desk.breakdowns': breakdownsTakeaway, 'desk.tasks': tasksLine(tasks, today, t) },
    words: wordsOf(t),
    now: state.now,
    names,
  };
}
