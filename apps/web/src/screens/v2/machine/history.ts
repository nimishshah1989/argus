import type { Ticket } from '@uptimo/shared/replies';
import { formatMinutes } from '../../../ui/v2/format.js';
import { dayText, type Translate } from '../figures/read.js';
import type { Cell, TableModel } from '../figures/table.js';
import { commonWords, tableWords } from '../figures/words.js';
import { number } from './format.js';
import type { MachineWorkModel } from './model.js';

/** One page of the machine's tickets (the most recently touched first), and whether the plant holds more than the page. */
export type MachineLog = { items: readonly Ticket[]; more: boolean };

/** The names behind the ids on a ticket; a person the plant no longer lists has none. */
export type Names = (personId: string | null) => string | null;

/** A breakdown is a `stopped` ticket that was not cancelled (ADR 0066: support jobs are not breakdowns). */
const breakdownsOf = (tickets: readonly Ticket[]): Ticket[] =>
  tickets
    .filter((x) => x.kind === 'stopped' && x.status !== 'cancelled')
    .sort((a, b) => Date.parse(b.reportedAt) - Date.parse(a.reportedAt));

const downOf = (ticket: Ticket): number | null => ticket.figures?.downtimeMin ?? null;

/** A day in the plant's own time zone, as `YYYY-MM-DD` (what `dayText` prints from). */
const dayIn = (iso: string, timeZone: string): string =>
  new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date(iso));

const text = (value: string, sort: number | string = value): Cell => ({ text: value, sort });

/**
 * The machine's breakdowns as its own log: the day, the ticket (the way to it at the desk), the problem, what was
 * done, who led it and how long the machine was down. The table's measure is the downtime, so the kit ranks the longest
 * stop first and says how few stops make half of it, as the "highest to lowest downtime" list of the plant's old tool did.
 */
export function historyBlock(
  log: MachineLog | null,
  at: { names: Names; timeZone: string },
  t: Translate,
): MachineWorkModel['history'] {
  const title = t('analytics.machine.history');
  const base = { title, none: t('analytics.machine.historyNone'), capped: null };
  if (log === null)
    return { ...base, unavailable: t('analytics.machine.historyUnavailable'), table: null };
  const rows = breakdownsOf(log.items);
  if (rows.length === 0) return { ...base, unavailable: null, table: null };
  const dash = t('analytics.value.none');
  const table: TableModel = {
    id: 'history',
    title,
    header: [
      { label: t('analytics.machine.history.date'), numeric: false },
      { label: t('analytics.machine.history.ticket'), numeric: false },
      { label: t('analytics.machine.history.problem'), numeric: false },
      { label: t('analytics.machine.history.done'), numeric: false },
      { label: t('analytics.machine.history.by'), numeric: false },
      { label: t('analytics.machine.history.down'), numeric: true },
    ],
    rows: rows.map((row) => {
      const day = dayIn(row.reportedAt, at.timeZone);
      const down = downOf(row);
      return [
        text(dayText(day), day),
        { ...text(row.ref), href: `/desk/${encodeURIComponent(row.id)}` },
        text(row.problem),
        text(row.closeNote?.trim() || dash),
        text(at.names(row.leadPersonId) ?? dash),
        text(formatMinutes(down), down ?? Number.NEGATIVE_INFINITY),
      ];
    }),
    chips: [],
    words: tableWords(commonWords(t), title, rows.length),
    meaning: { column: 5, worse: 'high', additive: true },
  };
  return {
    ...base,
    unavailable: null,
    table,
    capped: log.more ? t('analytics.machine.historyCapped', { shown: log.items.length }) : null,
  };
}

/**
 * Who has worked on this machine's breakdowns: each person, the breakdowns they led or put time into, and their
 * hands-on time, most time first. Time comes from the tickets' own work segments; a person the plant no longer lists
 * is left out, never shown as an id.
 */
export function peopleBlock(
  log: MachineLog | null,
  names: Names,
  t: Translate,
): MachineWorkModel['people'] {
  const title = t('analytics.machine.people');
  const none = t('analytics.machine.peopleNone');
  const tally = new Map<string, { jobs: number; minutes: number }>();
  for (const ticket of breakdownsOf(log?.items ?? [])) {
    const worked = new Map(Object.entries(ticket.figures?.perPerson ?? {}));
    if (ticket.leadPersonId && !worked.has(ticket.leadPersonId)) worked.set(ticket.leadPersonId, 0);
    for (const [id, minutes] of worked) {
      const row = tally.get(id) ?? { jobs: 0, minutes: 0 };
      tally.set(id, { jobs: row.jobs + 1, minutes: row.minutes + minutes });
    }
  }
  const rows = [...tally.entries()]
    .flatMap(([id, row]) => {
      const name = names(id);
      return name === null ? [] : [{ id, name, ...row }];
    })
    .sort((a, b) => b.minutes - a.minutes || b.jobs - a.jobs || a.name.localeCompare(b.name));
  if (rows.length === 0) return { title, none, table: null };
  return {
    title,
    none,
    table: {
      id: 'people',
      title,
      header: [
        { label: t('analytics.machine.people.person'), numeric: false },
        { label: t('analytics.machine.people.jobs'), numeric: true },
        { label: t('analytics.machine.people.time'), numeric: true },
      ],
      rows: rows.map((row) => [
        { ...text(row.name), chip: { kind: 'person', id: row.id, label: row.name } },
        text(number(row.jobs, 0), row.jobs),
        text(formatMinutes(row.minutes), row.minutes),
      ]),
      chips: [],
      words: tableWords(commonWords(t), title, rows.length),
    },
  };
}

/** How the machine is right now, from its open tickets: stopped (with the ticket), or nothing open against it. */
export function statusOf(
  tickets: readonly Ticket[] | null,
  breakdown: MachineWorkModel['breakdown'],
  t: Translate,
): MachineWorkModel['status'] {
  if (tickets === null) return null;
  if (breakdown)
    return {
      text: t('analytics.machine.status.stopped'),
      tone: 'loss',
      ticket: { ref: breakdown.ref, href: `/desk/${encodeURIComponent(breakdown.ticketId)}` },
    };
  return tickets.length > 0
    ? {
        text: t(
          tickets.length === 1
            ? 'analytics.machine.status.openOne'
            : 'analytics.machine.status.openMany',
          { count: tickets.length },
        ),
        tone: 'risk',
        ticket: null,
      }
    : { text: t('analytics.machine.status.clear'), tone: 'gain', ticket: null };
}
