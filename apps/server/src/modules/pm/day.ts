import type { PoolClient } from 'pg';
import { pmDayLoad, type PmDayPerson } from '@uptimo/domain/pm-day';
import { pmWorkingDay } from '@uptimo/domain/pm-lifecycle';
import type {
  PmCalendarItem,
  PmDayItem,
  PmDayPersonReply,
  PmDayReply,
  PmOccurrenceReply,
} from '@uptimo/shared';
import { maintenanceCrew } from '../identity/index.js';
import { machinesByIds, shiftLengths } from '../plant/index.js';
import { pmCalendarFor } from './calendar.js';
import { rosterAvailability } from './ports.js';
import { listOccurrences } from './repo/occurrences.js';
import { occurrenceReplies } from './view.js';

/** What the PM types add to a planned date when a plant has set them; both are absent otherwise. */
type TypedDate = PmOccurrenceReply & { typeName?: string; standardMinutes?: number };

function itemOf(one: PmCalendarItem, date: TypedDate | undefined, cell: string | null): PmDayItem {
  return {
    key: one.occurrenceId ?? one.ticketId ?? one.machineId,
    occurrenceId: one.occurrenceId,
    ticketId: one.ticketId,
    machineId: one.machineId,
    machineCode: one.machineCode,
    cell,
    title: one.title,
    ...(date?.typeName === undefined ? {} : { typeName: date.typeName }),
    standardMinutes: date?.standardMinutes ?? null,
    stage: one.stage,
    ...(one.jobStatus === undefined ? {} : { jobStatus: one.jobStatus }),
    toleranceDays: one.toleranceDays,
    people: date?.assignments ?? [],
  };
}

/** The day's PMs exactly as the calendar shows them, with their people. */
async function itemsOf(
  client: PoolClient,
  tenantId: string,
  day: string,
): Promise<{ today: string; items: PmDayItem[] }> {
  const range = { from: day, to: day };
  const calendar = await pmCalendarFor(client, tenantId, range);
  const rows = await listOccurrences(client, tenantId, range);
  const dates = new Map<string, TypedDate>(
    (await occurrenceReplies(client, tenantId, rows)).map((date) => [date.id, date]),
  );
  const machines = await machinesByIds(client, tenantId, [
    ...new Set(calendar.items.map((one) => one.machineId)),
  ]);
  const cells = new Map(machines.map((machine) => [machine.id, machine.cell]));
  return {
    today: calendar.today,
    items: calendar.items.map((one) =>
      itemOf(one, dates.get(one.occurrenceId ?? ''), cells.get(one.machineId) ?? null),
    ),
  };
}

/**
 * The people of the day and how long each works: the roster's own shift when it plans people that day, else the
 * plant's shortest shift, so the page never promises time that is not there.
 */
async function peopleOf(
  client: PoolClient,
  tenantId: string,
  q: { day: string; items: readonly PmDayItem[] },
): Promise<{ hoursFrom: PmDayReply['hoursFrom']; people: (PmDayPerson & { name: string })[] }> {
  const crew = await maintenanceCrew(client, tenantId);
  const names = new Map(crew.map((person) => [person.id, person.name]));
  // Someone put on a PM counts, whatever their team or seat.
  for (const item of q.items) for (const one of item.people) names.set(one.personId, one.name);
  const personIds = [...names.keys()];
  const lengths = await shiftLengths(client, tenantId);
  const plantShift = lengths.length === 0 ? null : Math.min(...lengths);
  const roster = new Map(
    (await rosterAvailability(client, tenantId, { from: q.day, to: q.day, personIds })).map(
      (row) => [row.personId, row],
    ),
  );
  const people = personIds.map((personId) => {
    const row = roster.get(personId);
    return {
      personId,
      name: names.get(personId)!,
      onShift: row?.available ?? true,
      minutes: row?.available === false ? null : (row?.minutes ?? plantShift),
    };
  });
  const rostered = [...roster.values()].some((row) => typeof row.minutes === 'number');
  return { hoursFrom: rostered ? 'roster' : plantShift === null ? 'none' : 'shift', people };
}

/** People on a PM first, then the free ones, then those not at work; by name inside each. */
const rank = (person: PmDayPersonReply): number =>
  person.pms.length > 0 ? 0 : person.onShift ? 1 : 2;

/**
 * One day of planned PMs (ADR 0317, PM32): the calendar's own PMs of the day, and each maintenance person's hours
 * against them. A missed PM took nobody's time, so it is listed and not counted. Nothing is written.
 */
export async function pmDayFor(
  client: PoolClient,
  tenantId: string,
  day: string,
): Promise<PmDayReply> {
  const { today, items } = await itemsOf(client, tenantId, day);
  const { hoursFrom, people } = await peopleOf(client, tenantId, { day, items });
  const load = pmDayLoad(
    people,
    items
      .filter((item) => item.stage !== 'missed')
      .map((item) => ({
        id: item.key,
        minutes: item.standardMinutes,
        personIds: item.people.map((one) => one.personId),
      })),
  );
  return {
    day,
    today,
    workingDay: pmWorkingDay(day),
    hoursFrom,
    items,
    people: people
      .map((person, i) => ({ ...person, ...load.people[i]! }))
      .sort((a, b) => rank(a) - rank(b) || a.name.localeCompare(b.name)),
    team: load.team,
  };
}
