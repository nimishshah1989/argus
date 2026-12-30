import type { Ticket } from '../api.js';

/**
 * A live ticket's minutes so far (29 Dec). The stored figures count only finished stretches: a job being worked on read
 * "0 min" of work and a paused job "0 min" waiting. A working job adds its open stretch, a paused job its open pause,
 * each up to `now`. Figures not arrived stay unknown ("—"), never a guess; a closed ticket's figures are unchanged.
 */
const sinceMin = (iso: string, now: string): number =>
  Math.max(0, Math.floor((Date.parse(now) - Date.parse(iso)) / 60_000));

export function handsOnSoFar(ticket: Ticket, now: string): number | undefined {
  const finished = ticket.figures?.activeMin;
  if (finished === undefined || ticket.status !== 'working' || !ticket.segmentStartedAt)
    return finished;
  return finished + sinceMin(ticket.segmentStartedAt, now);
}

export function waitedSoFar(ticket: Ticket, now: string): number | undefined {
  const finished = ticket.figures?.waitMin;
  if (finished === undefined || ticket.status !== 'waiting' || !ticket.waitSince) return finished;
  return finished + sinceMin(ticket.waitSince, now);
}
