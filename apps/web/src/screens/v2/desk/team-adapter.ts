import { TASK_CHANNEL } from '@uptimo/shared';
import type { TFunction } from 'i18next';
import type { Config, Ticket } from '../../../api.js';
import { actorFrom, quickSpec } from '../../../components/actionSpecs.js';
import {
  elapsedLabel,
  formatMinutes,
  machineLabel,
  peopleNames,
} from '../../../components/format.js';
import { handsOnSoFar, waitedSoFar } from '../../../components/live-minutes.js';
import type { TakeawayData } from '../../../ui/v2/takeaway.js';
import {
  cancelledLast24h,
  closedLast30Days,
  dayReportHref,
  monthlyTotals,
  ticketTime,
  todayDate,
} from '../../desk/views.js';
import { tagOf } from '../insight.js';
import type {
  MineCard,
  MineInput,
  MineModel,
  MonthBlock,
  TeamInput,
  TeamModel,
  TicketRowItem,
  WindowBlock,
  WindowRead,
  WorkingRow,
} from './team-model.js';
import { waitingFirst } from './team-model.js';
import { shownRef } from '../ticket-ref.js';

/** A job raised from a PM date: Team keeps it in every list and marks its card PM (ADR 0299). */
const isPm = (ticket: Ticket): boolean => ticket.raisedChannel === 'pm';

/** A live job's minutes so far (shared with the ticket page): the Team tab read "0 min" for a running job. */
export const jobHandsOn = handsOnSoFar;
export const jobWaited = waitedSoFar;

/** v1 `ClosedSection.monthLabel`: `2026-11` as "November 2026", read as UTC. */
const monthLabel = (month: string): string =>
  new Intl.DateTimeFormat('en-GB', { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(
    new Date(`${month}-01T00:00:00Z`),
  );

/** v1 `TeamPanel.waitText`: the plant list's label, else the raw code, else a dash. */
function waitText(ticket: Ticket, config: Config | undefined): string {
  if (!ticket.waitReason) return '—';
  const item = (config?.lists.wait_reason ?? []).find((entry) => entry.code === ticket.waitReason);
  return item?.label ?? ticket.waitReason;
}

/**
 * A row linking to the ticket. The machine is its own line, so the detail line never repeats it (Bhaven's demo note
 * D8: a closed card printed "VC-01" twice): the section's detail, else the problem.
 */
function row(
  ticket: Ticket,
  machines: Config['machines'],
  time: string,
  detail?: string,
): TicketRowItem {
  const machine = machineLabel(ticket, machines);
  return {
    id: ticket.id,
    ref: shownRef(ticket.ref),
    machine,
    detail: detail ?? ticket.problem,
    time,
    ...(isPm(ticket) ? { pm: true as const } : {}),
  };
}

/** A closed job's second line: what was wrong and how long the repair took ("Spindle noise · Repair 1 h 20 min"). */
function closedLine(ticket: Ticket, t: TFunction): string {
  const repair = ticket.figures?.repairMin;
  const key = ticket.raisedChannel === TASK_CHANNEL ? 'deskLists.took' : 'deskLists.repair';
  const time = repair ? t(key, { time: formatMinutes(repair) }) : null;
  return [ticket.problem, time].filter(Boolean).join(' · ');
}

/**
 * `/desk/mine` from the Mine window, the login and `/config`. Windows and the day report href come from v1's
 * `screens/desk/views.ts` (kept, imported: `closedLast30Days`, `dayReportHref`, `todayDate`); each card's quick
 * button from `components/actionSpecs.ts` `quickSpec` with `actorFrom(me)`.
 */
export function mineModel(input: MineInput, t: TFunction): MineModel {
  const { mine, me, config, now } = input;
  const machines = config?.machines ?? [];
  const actor = me ? actorFrom(me) : null;
  const card = (ticket: Ticket): MineCard => ({
    ticket,
    machine: machineLabel(ticket, machines),
    quick: actor ? quickSpec(ticket, actor) : null,
  });
  // PM jobs live on the Desk's PM tab (Nimish, 23 Dec): each job shows in one place.
  const items = mine.items.filter((x) => x.raisedChannel !== 'pm');
  const inProgress = items.filter((x) => x.status === 'working').map(card);
  const waiting = items.filter((x) => x.status === 'waiting').map(card);
  const date = todayDate(new Date(now));
  return {
    state: mine.loading && mine.items.length === 0 ? 'loading' : mine.error ? 'error' : 'ready',
    error: mine.error,
    now,
    names: peopleNames(config?.people),
    inProgress,
    waiting,
    closed: closedLast30Days(items, now).map((x) =>
      row(x, machines, elapsedLabel(x.closedAt ?? x.reportedAt, now), closedLine(x, t)),
    ),
    empty: inProgress.length === 0 && waiting.length === 0 ? t('desk.mineEmpty') : null,
    dayReport: { href: dayReportHref(date), file: `day-report-${date}.pdf` },
    words: {
      inProgress: t('status.working'),
      waiting: t('status.waiting'),
      closed: t('desk.view.closed30d'),
      none: t('desk.view.none'),
      dayReport: t('deskApp.myReport'),
      dayReportSub: t('deskApp.reportSub'),
      dayReportError: t('desk.mine.dayReportError'),
    },
  };
}

function block(read: WindowRead, rows: () => TicketRowItem[], empty: string): WindowBlock {
  const state = read.loading ? 'loading' : read.error ? 'error' : 'ready';
  return { state, error: read.error, rows: state === 'ready' ? rows() : [], empty };
}

/** "1 job is paused for Spare part; 2 for Vendor visit.": paused jobs counted by reason, most first; '' when none. */
function pausedLine(live: Ticket[], config: Config | undefined, t: TFunction): string {
  const counts = new Map<string, number>();
  for (const ticket of waitingFirst(live)) {
    const reason = waitText(ticket, config);
    counts.set(reason, (counts.get(reason) ?? 0) + 1);
  }
  const parts = [...counts]
    .sort((a, b) => b[1] - a[1])
    .map(([reason, count], i) =>
      t(i === 0 ? 'deskLists.takeaway.paused' : 'deskLists.takeaway.pausedMore', {
        count,
        reason,
      }),
    );
  return parts.length === 0 ? '' : `${parts.join('; ')}.`;
}

/**
 * Who is on the single longest working job: its lead, its hands-on minutes, its machine; then the paused jobs by
 * reason. Nothing when nobody is working.
 */
function longestLine(
  live: Ticket[],
  names: Record<string, string>,
  { config, t, now }: { config: Config | undefined; t: TFunction; now: string },
): TakeawayData | null {
  const machines = config?.machines ?? [];
  const top = live
    .filter((x) => x.status === 'working')
    .reduce<Ticket | undefined>(
      (a, b) => (a && (jobHandsOn(a, now) ?? 0) >= (jobHandsOn(b, now) ?? 0) ? a : b),
      undefined,
    );
  if (!top) return null;
  return {
    text: [
      t('deskLists.takeaway.teamLongest', {
        name: (top.leadPersonId && names[top.leadPersonId]) || t('common.teamMember'),
        minutes: formatMinutes(jobHandsOn(top, now)),
        machine: machineLabel(top, machines),
      }),
      pausedLine(live, config, t),
    ]
      .filter(Boolean)
      .join(' '),
    tone: 'neutral',
    tag: tagOf('neutral', (k) => t(k)),
    outlier: top.ref,
  };
}

function monthBlocks(closedRows: Ticket[], who: (personId: string) => string): MonthBlock[] {
  return monthlyTotals(closedRows).map(({ month, rows }) => ({
    month,
    label: monthLabel(month),
    rows: rows.map((r) => ({
      personId: r.personId,
      name: who(r.personId),
      primary: formatMinutes(r.primary),
      support: r.support > 0 ? formatMinutes(r.support) : null,
    })),
  }));
}

const ROLE_KEYS = { primary: 'role.primary', support: 'role.support' } as const;

/**
 * Working now (S28): each person on a working job with their crew role and minutes on it, the job with the most
 * hands-on time first and its lead first; then the paused jobs, longest wait first, with what they wait for. The lead
 * is the ticket's own; the others come from `/state/crew`.
 */
function workingRows(
  input: TeamInput,
  who: (personId: string) => string,
  t: TFunction,
): Pick<TeamModel, 'working' | 'paused'> {
  const { state, crew = [], config, now } = input;
  const machines = config?.machines ?? [];
  const active = state.open
    .filter((x) => x.status === 'working')
    .sort((a, b) => (jobHandsOn(b, now) ?? 0) - (jobHandsOn(a, now) ?? 0));
  const rowsOf = (ticket: Ticket, paused: boolean): WorkingRow[] => {
    const people: { personId: string; role: string }[] = [];
    if (ticket.leadPersonId) people.push({ personId: ticket.leadPersonId, role: t('role.lead') });
    for (const member of crew)
      if (member.ticketId === ticket.id && member.personId !== ticket.leadPersonId)
        people.push({ personId: member.personId, role: t(ROLE_KEYS[member.role]) });
    const stateText = paused
      ? t('deskLists.pausedFor', { reason: waitText(ticket, config) })
      : t('status.working');
    const base = {
      ticketId: ticket.id,
      ref: shownRef(ticket.ref),
      machine: machineLabel(ticket, machines),
      jobMinutes: formatMinutes(jobHandsOn(ticket, now)),
      ...(isPm(ticket) ? { pm: true as const } : {}),
    };
    // A paused job nobody holds (handed over, not picked up) still shows, without a person.
    if (people.length === 0)
      return paused
        ? [
            {
              ...base,
              key: ticket.id,
              name: '—',
              role: '—',
              state: stateText,
              paused,
              minutes: '—',
            },
          ]
        : [];
    return people.map(({ personId, role }) => ({
      ...base,
      key: `${ticket.id}:${personId}`,
      name: who(personId),
      role,
      state: stateText,
      paused,
      minutes: formatMinutes(
        ticket.figures?.perPerson[personId] ??
          (personId === ticket.leadPersonId ? jobHandsOn(ticket, now) : 0),
      ),
    }));
  };
  return {
    working: active.flatMap((x) => rowsOf(x, false)),
    paused: waitingFirst(state.open).flatMap((x) => rowsOf(x, true)),
  };
}

/**
 * `/desk/team` from `/state`, `/state/crew` and the two windows. Totals come from `views.ts` (
 * `cancelledLast24h`, `closedLast30Days`, `monthlyTotals`); the Waiting list from `waitingFirst`; the takeaway
 * is computed here.
 */
export function teamModel(input: TeamInput, t: TFunction): TeamModel {
  const { state, config, cancelled, closed, now } = input;
  const machines = config?.machines ?? [];
  const names = peopleNames(config?.people);
  const who = (personId: string) => names[personId] ?? t('common.teamMember');
  const none = t('desk.view.none');
  const closedRows = closedLast30Days(closed.items, now);
  const closedBlock = block(
    closed,
    () =>
      closedRows.map((x) =>
        row(x, machines, elapsedLabel(x.closedAt ?? x.reportedAt, now), closedLine(x, t)),
      ),
    none,
  );
  const months = closedBlock.state === 'ready' ? monthBlocks(closedRows, who) : [];
  return {
    ...workingRows(input, who, t),
    waiting: waitingFirst(state.open).map((x) =>
      row(x, machines, formatMinutes(jobWaited(x, now)), waitText(x, config)),
    ),
    notStarted: state.open
      .filter((x) => x.status === 'open')
      .map((x) => row(x, machines, elapsedLabel(x.reportedAt, now), x.problem)),
    cancelled: block(
      cancelled,
      () =>
        cancelledLast24h(cancelled.items, now).map((x) =>
          row(x, machines, elapsedLabel(new Date(ticketTime(x)).toISOString(), now)),
        ),
      none,
    ),
    closed: { ...closedBlock, months },
    takeaways: { 'desk.team': longestLine(state.open, names, { config, t, now }) },
    words: {
      workingNow: t('desk.view.workingNow'),
      waiting: t('status.waiting'),
      notStarted: t('desk.view.notStarted'),
      cancelled: t('desk.view.cancelled24h'),
      closed: t('desk.view.closed30d'),
      monthly: t('desk.view.monthly'),
      none,
      nobody: t('desk.teamNowEmpty'),
    },
  };
}
