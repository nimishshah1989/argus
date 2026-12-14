import type { PoolClient } from 'pg';
import { BREAKDOWN_CHANNELS, isBreakdownChannel, isPlannedChannel } from '@uptimo/shared';
import type { FlowEvent, FlowInput, FlowStretch, FlowTicket } from '@uptimo/domain/workflow';
import { peopleForEngine, personCode, personNames, tenantInfo } from '../identity/index.js';
import { waitReasonsForInsights } from '../plant/index.js';
import {
  eventsForWorkFlow,
  liveBreakdownSpan,
  stretchesForWorkFlow,
  ticketsForWorkFlow,
} from '../tickets/index.js';

type Db = Pick<PoolClient, 'query'>;
type Row = Record<string, unknown>;

const iso = (value: unknown): string | null =>
  value === null || value === undefined ? null : new Date(value as string | Date).toISOString();
const text = (value: unknown): string | null =>
  value === null || value === undefined ? null : String(value);
const num = (value: unknown): number | null => {
  if (value === null || value === undefined) return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
};

const ticket = (row: Row): FlowTicket => ({
  id: row.id as string,
  ref: row.ref as string,
  kind: row.kind as FlowTicket['kind'],
  status: row.status as FlowTicket['status'],
  live: isBreakdownChannel(row.raised_channel as string | null),
  planned: isPlannedChannel(row.raised_channel as string | null),
  machineId: text(row.machine_id),
  place: String(row.place ?? ''),
  category: text(row.category),
  reportedAt: iso(row.reported_at)!,
  closedAt: iso(row.closed_at),
  responseMin: num(row.response_min),
  activeMin: num(row.active_min),
  waitMin: num(row.wait_min),
  vendorMin: num(row.vendor_min),
  handoverWaitMin: num(row.handover_wait_min),
  downtimeMin: num(row.downtime_min),
  transfers: num(row.transfers) ?? 0,
  waitReason: text(row.wait_reason),
  waitSince: iso(row.wait_since),
  assignedToPersonId: text(row.assigned_to_person_id),
  handbackSince: iso(row.handback_since),
});

const stretch = (row: Row): FlowStretch => ({
  personId: row.person_id as string,
  ticketId: row.ticket_id as string,
  role: row.role as FlowStretch['role'],
  startedAt: iso(row.started_at)!,
  endedAt: iso(row.ended_at),
  endReason: (row.end_reason as FlowStretch['endReason']) ?? null,
});

const event = (row: Row): FlowEvent => ({
  ticketId: row.ticket_id as string,
  type: row.type as FlowEvent['type'],
  at: iso(row.at)!,
  reason: text(row.reason),
});

/** Every `YYYY-MM` from the first to the last instant, in the plant's zone. */
function monthsBetween(first: Date, last: Date, timeZone: string): string[] {
  const of = (at: Date): string => at.toLocaleDateString('en-CA', { timeZone }).slice(0, 7);
  const months: string[] = [];
  let [year, month] = of(first).split('-').map(Number) as [number, number];
  const end = of(last);
  for (;;) {
    const key = `${year}-${String(month).padStart(2, '0')}`;
    months.push(key);
    if (key >= end) return months;
    month += 1;
    if (month > 12) [year, month] = [year + 1, 1];
  }
}

/**
 * The plant's rows for one window, as the work-flow layer's input (ADR 0110), read through the tickets, plant and
 * identity interfaces in the tenant's transaction. People carry their names (ADR 0059: screens show real names);
 * no free text is read at all, so there is nothing for the redactor to do (ADR 0076).
 */
export async function loadFlowInput(
  tx: Db,
  tenantId: string,
  window: { from: Date; to: Date; now: Date },
): Promise<{ input: FlowInput; months: string[] }> {
  const { time_zone: timeZone } = await tenantInfo(tx, tenantId);
  const names = await personNames(tx, tenantId);
  const span = await liveBreakdownSpan(tx, BREAKDOWN_CHANNELS);
  return {
    input: {
      timeZone,
      now: window.now.toISOString(),
      people: (await peopleForEngine(tx)).map((row) => ({
        id: row.id,
        name: names.get(personCode(row.id)) ?? 'Former staff',
        active: row.active,
      })),
      tickets: (await ticketsForWorkFlow(tx, window.from, window.to)).map(ticket),
      events: (await eventsForWorkFlow(tx, window.from, window.to)).map(event),
      stretches: (await stretchesForWorkFlow(tx, window.from, window.to)).map(stretch),
      waitReasons: (await waitReasonsForInsights(tx)).map((row) => ({
        code: String(row.code),
        label: String(row.label),
      })),
    },
    months: span.first
      ? monthsBetween(new Date(span.first as Date), new Date(span.last as Date), timeZone)
      : [],
  };
}
