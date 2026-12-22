import type { PoolClient } from 'pg';
import { personMinutes } from '@uptimo/domain';
import type { HistoryEvent } from '@uptimo/shared';
import { leadPersonOf } from './repo/history.js';
import { loadCrew, loadEvents, loadSegments } from './repo/ticket.js';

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

/**
 * What the ticket PDF's work timeline prints (Bhaven's note D2, ADR 0297): every event in the shape the WhatsApp
 * message reads, and everyone who worked on it with their minutes, the lead first, then by minutes.
 */
export async function ticketStory(client: PoolClient, ticketId: string): Promise<TicketStory> {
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
  return {
    events: events.map((event) => ({
      type: event.type,
      at: event.at.toISOString(),
      text: event.text,
      reason: event.reason ?? null,
      actingPersonId: event.actingPersonId,
      toPersonId: (event.payload?.toPersonId as string | undefined) ?? null,
      task: (event.payload?.task as HistoryEvent['task'] | undefined) ?? null,
      spare: (event.payload?.spare as string | undefined) ?? null,
      expectedOn: (event.payload?.expectedOn as string | undefined) ?? null,
    })),
    people,
  };
}
