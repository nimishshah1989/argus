import { longClock } from '@uptimo/shared';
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

/** The downtime the ticket's own clock counted, else the one its breakdown report wrote (imported history has no clock). */
const downOf = (ticket: Ticket): number | null =>
  ticket.figures?.downtimeMin ?? ticket.workDone?.downtimeMin ?? null;

/** What was done: the breakdown report's corrective action, else the close note. */
const doneOf = (ticket: Ticket): string | null =>
  ticket.workDone?.correctiveAction?.trim() || ticket.closeNote?.trim() || null;

/** Who did it: the people the report names, else the ticket's lead; each by name, the unlisted left out. */
function byOf(ticket: Ticket, names: Names): string | null {
  const ids = ticket.workDone?.doneByPersonIds.length
    ? ticket.workDone.doneByPersonIds
    : ticket.leadPersonId
      ? [ticket.leadPersonId]
      : [];
  const named = ids.map((id) => names(id)).filter((name): name is string => name !== null);
  return named.length > 0 ? named.join(', ') : null;
}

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
        text(doneOf(row) ?? dash),
        text(byOf(row, at.names) ?? dash),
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
 * Each person's breakdowns and hands-on minutes on this machine. Minutes stay null for a person no work clock timed (a
 * report that names them, or imported history): unknown, never 0.
 */
/** Who worked one breakdown: the work clock's minutes per person, then the lead and the report's people untimed. */
function workedOn(ticket: Ticket): Map<string, number | null> {
  const worked = new Map<string, number | null>(Object.entries(ticket.figures?.perPerson ?? {}));
  const named = [ticket.leadPersonId, ...(ticket.workDone?.doneByPersonIds ?? [])];
  for (const id of named) if (id && !worked.has(id)) worked.set(id, null);
  return worked;
}

interface PersonTally {
  jobs: number;
  minutes: number | null;
  /** Over 12 h on one breakdown: a clock most likely left running, said beside the time (22 Dec sweep). */
  ranOn: boolean;
}

function tallyPeople(log: MachineLog | null): Map<string, PersonTally> {
  const tally = new Map<string, PersonTally>();
  for (const ticket of breakdownsOf(log?.items ?? [])) {
    for (const [id, minutes] of workedOn(ticket)) {
      const row = tally.get(id) ?? { jobs: 0, minutes: null, ranOn: false };
      const sum = minutes === null ? row.minutes : (row.minutes ?? 0) + minutes;
      tally.set(id, { jobs: row.jobs + 1, minutes: sum, ranOn: row.ranOn || longClock(minutes) });
    }
  }
  return tally;
}

/**
 * Who has worked on this machine's breakdowns: each person, the breakdowns they led or put time into, and their
 * hands-on time, most time first. Time comes from the tickets' own work segments; the people a breakdown report names
 * count as having worked it, with no time unless a work clock timed them. A person the plant no longer lists is left
 * out, never shown as an id.
 */
export function peopleBlock(
  log: MachineLog | null,
  names: Names,
  t: Translate,
): MachineWorkModel['people'] {
  const title = t('analytics.machine.people');
  const none = t('analytics.machine.peopleNone');
  const tally = tallyPeople(log);
  const rows = [...tally.entries()]
    .flatMap(([id, row]) => {
      const name = names(id);
      return name === null ? [] : [{ id, name, ...row }];
    })
    .sort(
      (a, b) =>
        (b.minutes ?? -1) - (a.minutes ?? -1) || b.jobs - a.jobs || a.name.localeCompare(b.name),
    );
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
        row.minutes === null
          ? text(t('analytics.value.none'), Number.NEGATIVE_INFINITY)
          : text(
              row.ranOn
                ? t('workClock.leftRunning', { time: formatMinutes(row.minutes) })
                : formatMinutes(row.minutes),
              row.minutes,
            ),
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
