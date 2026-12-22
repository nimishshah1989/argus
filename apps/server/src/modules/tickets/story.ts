import type { PoolClient } from 'pg';
import { personMinutes } from '@uptimo/domain';
import { withTaskAnswers, type HistoryEvent } from '@uptimo/shared';
import { leadPersonOf } from './repo/history.js';
import { loadCrew, loadEvents, loadSegments } from './repo/ticket.js';
import { taskRowsOf } from './repo/tasks.js';
import { productionOk } from './tasks.js';

/** One person on a ticket: their role on it (lead, primary, support) and their hands-on minutes. */
export interface StoryPerson {
  personId: string;
  role: string | null;
  minutes: number;
}

export interface TicketStory {
  events: HistoryEvent[];
  people: StoryPerson[];
}

/** Production's answers on this breakdown's done tasks, for its history (Bhaven's note D11). */
async function taskAnswers(client: PoolClient, tenantId: string, ticketId: string) {
  return (await taskRowsOf(client, tenantId, ticketId)).map((row) => ({
    ref: row.ref as string,
    production: productionOk(row),
  }));
}

/**
 * What the ticket PDF's work timeline prints (Bhaven's note D2, ADR 0297): every event in the shape the WhatsApp
 * message reads, and everyone who worked on it with their minutes, the lead first, then by minutes.
 */
export async function ticketStory(
  client: PoolClient,
  ticketId: string,
  tenantId: string,
): Promise<TicketStory> {
  const [events, crew, segments, lead] = [
    await loadEvents(client, ticketId),
    await loadCrew(client, ticketId),
    await loadSegments(client, ticketId),
    await leadPersonOf(client, ticketId),
  ];
  const minutes = personMinutes(segments, new Date());
  const ids = [...new Set([...(lead ? [lead] : []), ...crew.map((m) => m.personId)])];
  const people = ids
    .map((personId) => ({
      personId,
      role: personId === lead ? 'lead' : (crew.find((m) => m.personId === personId)?.role ?? null),
      minutes: minutes[personId] ?? 0,
    }))
    .sort((a, b) => Number(b.role === 'lead') - Number(a.role === 'lead') || b.minutes - a.minutes);
  const lines: HistoryEvent[] = events.map((event) => ({
    type: event.type,
    at: event.at.toISOString(),
    text: event.text,
    reason: event.reason ?? null,
    actingPersonId: event.actingPersonId,
    toPersonId: (event.payload?.toPersonId as string | undefined) ?? null,
    task: (event.payload?.task as HistoryEvent['task'] | undefined) ?? null,
    spare: (event.payload?.spare as string | undefined) ?? null,
    expectedOn: (event.payload?.expectedOn as string | undefined) ?? null,
  }));
  return {
    events: withTaskAnswers(lines, await taskAnswers(client, tenantId, ticketId)),
    people,
  };
}
