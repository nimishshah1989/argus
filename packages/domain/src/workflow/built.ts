import { plantDay } from '../analytics/plant-day.js';
import { crewTickets, dayBounds, personDay, type DayBlock, type PersonDay } from './day.js';
import type { FlowPersonMonth, FlowRaised } from './month-types.js';
import { LONG_STRETCH_MIN, type FlowInput, type FlowStretch, type FlowTicket } from './types.js';

const MINUTE_MS = 60_000;
const HOUR_MS = 3_600_000;

/** The month's ground: each person's built days, and what the panels share. */
export interface Built {
  month: string;
  timeZone: string;
  start: number;
  end: number;
  now: number;
  /** personId → plant date → that day; only days with work logged. */
  days: Map<string, Map<string, PersonDay>>;
  stretchesOf: Map<string, FlowStretch[]>;
  crew: Set<string>;
  /** Who started each ticket: the person of its earliest work stretch. */
  startedBy: Map<string, string>;
  nameOf: (personId: string) => string;
  byName: (a: string, b: string) => number;
}

/** A live breakdown: a stopped machine raised in the app. A row from the old log has no clock times. */
export const isBreakdown = (ticket: FlowTicket): boolean =>
  ticket.kind === 'stopped' && ticket.live && !ticket.planned;

const endOf = (stretch: FlowStretch, now: number): number =>
  stretch.endedAt === null ? now : Date.parse(stretch.endedAt);

function starters(stretches: readonly FlowStretch[]): Map<string, string> {
  const first = new Map<string, FlowStretch>();
  for (const stretch of stretches) {
    const known = first.get(stretch.ticketId);
    if (!known || Date.parse(stretch.startedAt) < Date.parse(known.startedAt))
      first.set(stretch.ticketId, stretch);
  }
  return new Map([...first].map(([ticketId, stretch]) => [ticketId, stretch.personId]));
}

/** The plant dates of the month a person's stretches touch. */
function touchedDates(mine: readonly FlowStretch[], ground: Built): Set<string> {
  const touched = new Set<string>();
  for (const stretch of mine) {
    const from = Math.max(Date.parse(stretch.startedAt), ground.start);
    const to = Math.min(endOf(stretch, ground.now), ground.end);
    if (to <= from) continue;
    for (let at = from; at < to; at += HOUR_MS)
      touched.add(plantDay(new Date(at), ground.timeZone));
    touched.add(plantDay(new Date(to - 1), ground.timeZone));
  }
  return touched;
}

/** Every person with a stretch touching the month, one built day for each date they logged work on. */
export function buildMonth(input: FlowInput, month: string, dates: readonly string[]): Built {
  const names = new Map(input.people.map((p) => [p.id, p.name]));
  const nameOf = (id: string): string => names.get(id) ?? 'Former staff';
  const ground: Built = {
    month,
    timeZone: input.timeZone,
    start: dayBounds(dates[0]!, input.timeZone).start,
    end: dayBounds(dates.at(-1)!, input.timeZone).end,
    now: Date.parse(input.now),
    days: new Map(),
    stretchesOf: new Map(),
    crew: crewTickets(input.stretches),
    startedBy: starters(input.stretches),
    nameOf,
    byName: (a, b) => nameOf(a).localeCompare(nameOf(b)) || a.localeCompare(b),
  };
  for (const stretch of input.stretches) {
    if (Date.parse(stretch.startedAt) >= ground.end || endOf(stretch, ground.now) <= ground.start)
      continue;
    const list = ground.stretchesOf.get(stretch.personId) ?? [];
    list.push(stretch);
    ground.stretchesOf.set(stretch.personId, list);
  }
  for (const [personId, mine] of ground.stretchesOf) {
    const days = new Map<string, PersonDay>();
    for (const date of touchedDates(mine, ground)) {
      const one = personDay({ ...input, personId, date, stretches: mine, crew: ground.crew });
      if (one.span) days.set(date, one);
    }
    if (days.size) ground.days.set(personId, days);
  }
  return ground;
}

/** What a person's day shows at one minute, inside their own logged day; null outside it. */
function blockAt(one: PersonDay | undefined, minute: number): DayBlock | null {
  if (!one?.span || minute < one.span.from || minute >= one.span.to) return null;
  return one.blocks.find((b) => minute >= b.from && minute < b.to) ?? null;
}

/**
 * Each breakdown raised, against the people with logged work that day. "Nothing logged" is judged inside each
 * person's own logged day, from their first to their last logged work that date, as the earlier tool did.
 */
export function raisedOf(counted: readonly FlowTicket[], ground: Built): FlowRaised[] {
  return counted
    .map((ticket) => {
      const date = plantDay(ticket.reportedAt, ground.timeZone);
      const from = dayBounds(date, ground.timeZone).start;
      const minute = Math.floor((Date.parse(ticket.reportedAt) - from) / MINUTE_MS);
      const tally = { nothingLogged: 0, busy: 0, unclear: 0, active: 0 };
      for (const days of ground.days.values()) {
        const one = days.get(date);
        if (!one) continue;
        tally.active++;
        const kind = blockAt(one, minute)?.kind;
        if (kind === 'work') tally.busy++;
        else if (kind === 'long') tally.unclear++;
        else if (kind) tally.nothingLogged++;
      }
      return {
        ticketId: ticket.id,
        ref: ticket.ref,
        place: ticket.place,
        at: ticket.reportedAt,
        date,
        minute,
        startedByPersonId: ground.startedBy.get(ticket.id) ?? null,
        responseMin: ticket.responseMin,
        ...tally,
      };
    })
    .sort((a, b) => Date.parse(a.at) - Date.parse(b.at));
}

function personRow(
  personId: string,
  ground: Built,
  raised: readonly FlowRaised[],
): FlowPersonMonth {
  const mine = ground.days.get(personId)!;
  const days = [...mine.values()].sort((a, b) => a.date.localeCompare(b.date));
  const jobs = new Set<string>();
  for (const one of days)
    for (const block of one.blocks)
      if (block.kind === 'work' || block.kind === 'long') jobs.add(block.ticketId as string);
  return {
    personId,
    name: ground.nameOf(personId),
    days: days.map((one) => ({
      date: one.date,
      workedMin: one.totals.workedMin,
      longMin: one.totals.longMin,
      raisedWhileNothing: raised.filter((r) => {
        const kind = r.date === one.date ? blockAt(one, r.minute)?.kind : undefined;
        return kind !== undefined && kind !== 'work' && kind !== 'long';
      }).length,
    })),
    workedMin: days.reduce((total, one) => total + one.totals.workedMin, 0),
    jobs: jobs.size,
    daysWithWork: days.filter((one) => one.totals.workedMin > 0).length,
    longStretches: ground.stretchesOf.get(personId)!.filter((s) => {
      const from = Date.parse(s.startedAt);
      const inMonth = from >= ground.start && from < ground.end;
      return inMonth && endOf(s, ground.now) - from > LONG_STRETCH_MIN * MINUTE_MS;
    }).length,
  };
}

/** Who was engaged: one row per person with work logged in the month, by name. Nothing here ranks them. */
export function peopleOf(ground: Built, raised: readonly FlowRaised[]): FlowPersonMonth[] {
  return [...ground.days.keys()].sort(ground.byName).map((id) => personRow(id, ground, raised));
}
