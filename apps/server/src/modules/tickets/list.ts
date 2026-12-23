import type { FastifyReply, FastifyRequest } from 'fastify';
import type { Pool, PoolClient } from 'pg';
import {
  apiError,
  isBreakdownChannel,
  listTicketsQuerySchema,
  type PmSignSlot,
} from '@uptimo/shared';
import * as domain from '@uptimo/domain';
import { withTenant } from '@uptimo/db';
import { withTicketParts, type TicketActor } from '../../kernel/index.js';
import { requireAuth, tenantInfo } from '../identity/index.js';
import { pmChecklistFor } from '../plant/index.js';
import { toldByEscalationStep } from '../notifications/index.js';
import * as tm from './mapper.js';
import * as sql from './repo/ticket.js';
import * as report from './repo/report.js';
import { lockoutsOf, lockoutOf } from './lockout.js';
import { followUpsByParent, taskParts } from './tasks.js';
import { planOfJob, pmPlanForJob } from './pm-close.js';
import { loadPmDraft } from './repo/pm-draft.js';
import { pmSignable } from './pm-signoff.js';
import { plannedOnPm } from './ports.js';
import { machineDowntimeReports } from './repo/desk-reads.js';
import {
  needReportRows,
  openTicketRows,
  segmentRowsFor,
  selectTicketPage,
  ticketRowById,
  type ListFilters,
} from './repo/list.js';

function encodeCursor(updatedAt: string, id: string): string {
  return Buffer.from(`${updatedAt}|${id}`, 'utf8').toString('base64url');
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function decodeCursor(cursor: string | undefined): { updatedAt: string; id: string } | null {
  if (!cursor) return null;
  const raw = Buffer.from(cursor, 'base64url').toString('utf8');
  const sep = raw.indexOf('|');
  const updatedAt = sep < 0 ? '' : raw.slice(0, sep);
  const id = sep < 0 ? '' : raw.slice(sep + 1);
  if (!updatedAt || !UUID_RE.test(id) || Number.isNaN(Date.parse(updatedAt))) {
    throw new Error('invalid cursor');
  }
  return { updatedAt, id };
}

function csv(raw: string | undefined): string[] | null {
  return raw ? raw.split(',').filter(Boolean) : null;
}

export function projectTicket(
  row: Record<string, unknown>,
  perPerson?: Record<string, number>,
): Record<string, unknown> {
  const ticket = tm.rowToTicket(row);
  const figures = tm.figuresFromRow(row);
  if (perPerson) figures.perPerson = perPerson;
  ticket.figures = figures;
  return tm.ticketProjection(ticket, tm.rowExtras(row));
}

async function loadPerPerson(
  client: PoolClient,
  tenantId: string,
  ticketIds: string[],
  now: Date,
): Promise<Record<string, Record<string, number>>> {
  if (ticketIds.length === 0) return {};
  const rows = await segmentRowsFor(client, tenantId, ticketIds);
  const byTicket: Record<string, domain.WorkSegment[]> = {};
  for (const row of rows) {
    const id = row.ticket_id as string;
    (byTicket[id] ??= []).push({
      personId: row.person_id as string,
      role: row.role as domain.WorkSegment['role'],
      startedAt: new Date(row.started_at as string | number | Date),
      ...(row.ended_at ? { endedAt: new Date(row.ended_at as string | number | Date) } : {}),
    });
  }
  const result: Record<string, Record<string, number>> = {};
  for (const [id, segments] of Object.entries(byTicket)) {
    result[id] = domain.personMinutes(segments, now);
  }
  return result;
}

async function queryList(
  client: PoolClient,
  tenantId: string,
  filters: ListFilters,
  actor: TicketActor,
): Promise<{ items: unknown[]; nextCursor: string | null }> {
  const rows = await selectTicketPage(client, tenantId, filters);

  const page = rows.slice(0, filters.limit);
  const perPerson = await loadPerPerson(
    client,
    tenantId,
    page.map((row) => row.id as string),
    new Date(),
  );
  const items = await withTicketParts(client, { tenantId, actor }, page, (row) =>
    projectTicket(row, perPerson[row.id as string]),
  );
  const lockouts = await lockoutsOf(
    client,
    { tenantId, loginId: actor.loginId },
    page.map((row) => ({
      id: row.id as string,
      status: row.status as string,
      workType: (row.work_type as string | null) ?? null,
    })),
  );
  const done = await report.workDoneOf(
    client,
    tenantId,
    page.filter((row) => row.status === 'closed').map((row) => row.id as string),
  );
  const followUps = await followUpsByParent(
    client,
    tenantId,
    page.map((row) => row.id as string),
    actor.role,
  );
  for (const item of items) {
    const lockout = lockouts.get(item.id as string);
    if (lockout) item.lockout = lockout;
    const work = done.get(item.id as string);
    if (work) item.workDone = work;
    const tasks = followUps.get(item.id as string);
    if (tasks) item.followUps = tasks;
  }
  let nextCursor: string | null = null;
  if (rows.length > filters.limit) {
    const last = page[page.length - 1] as Record<string, unknown>;
    nextCursor = encodeCursor(last.updated_at_cursor as string, last.id as string);
  }
  return { items, nextCursor };
}

export async function listTickets(
  pool: Pool,
  request: FastifyRequest,
  reply: FastifyReply,
): Promise<void> {
  const ctx = await requireAuth(pool, request, reply);
  if (!ctx) return;
  const parsed = listTicketsQuerySchema.safeParse(request.query ?? {});
  if (!parsed.success) {
    const field = parsed.error.issues[0]?.path.join('.');
    reply.code(422).send(apiError('validation', 'Invalid query', field || undefined));
    return;
  }
  const q = parsed.data;

  let cursor: { updatedAt: string; id: string } | null;
  try {
    cursor = decodeCursor(q.cursor);
  } catch {
    reply.code(422).send(apiError('validation', 'Invalid cursor', 'cursor'));
    return;
  }

  const filters: ListFilters = {
    statuses: csv(q.status),
    kinds: csv(q.kind),
    channels: csv(q.channel),
    machineId: q.machineId,
    personId: q.personId,
    raisedBy: q.raisedBy,
    from: q.from,
    to: q.to,
    since: q.since,
    cursor,
    limit: q.limit,
  };
  const result = await withTenant(pool, ctx.tenantId, (client) =>
    queryList(client, ctx.tenantId, filters, ctx),
  );
  reply.send(result);
}

/**
 * What `/state` carries: the open tickets, and the closed `no_report` ones from the last 7 days (the acting person's
 * own, or all for management). Both go through the reply parts in one pass, so the parts' reads (the roster, for
 * one) happen once for the whole reply.
 */
export async function loadState(
  pool: Pool,
  tenantId: string,
  actor: TicketActor,
): Promise<{ open: unknown[]; needReport: unknown[] }> {
  return withTenant(pool, tenantId, async (client) => {
    const openRows = await openTicketRows(client, tenantId);
    const reportRows = await needReportRows(client, tenantId, actor);
    const rows = [...openRows, ...reportRows];
    const all = await withTicketParts(client, { tenantId, actor }, rows, (row) =>
      projectTicket(row),
    );
    const open = all.slice(0, openRows.length);
    // The Open desk hides a flagged ticket's quick Start by this; the ticket page still reads it in full.
    const lockouts = await lockoutsOf(
      client,
      { tenantId, loginId: actor.loginId },
      openRows.map((row) => ({
        id: row.id as string,
        status: row.status as string,
        workType: (row.work_type as string | null) ?? null,
      })),
    );
    for (const ticket of open) {
      const lockout = lockouts.get(ticket.id as string);
      if (lockout) ticket.lockout = lockout;
    }
    return { open, needReport: all.slice(openRows.length) };
  });
}

/** Stored minutes for history and planned work, a fresh computation for a live breakdown. */
function detailFigures(
  row: Record<string, unknown>,
  ticket: domain.Ticket,
  events: Awaited<ReturnType<typeof sql.loadEvents>>,
  segments: domain.WorkSegment[],
): domain.Figures {
  const now = new Date();
  if (!isBreakdownChannel(row.raised_channel as string | null)) {
    return { ...tm.figuresFromRow(row), perPerson: domain.personMinutes(segments, now) };
  }
  return tm.recomputeFigures(ticket, events, segments, {
    overrides: (row.overrides as Record<string, unknown>) ?? {},
    now,
  });
}

/**
 * An escalation step as the history shows it. Who was told comes from the notifications that point at the event;
 * once those are purged (90 days) a step that did tell people reads `null`, not an empty list that looks like nobody.
 */
function escalationStep(
  event: { id?: string; payload: Record<string, unknown> },
  told: Map<string, string[]>,
): object | null {
  const step = event.payload.escalation as { toldCount?: number } | undefined;
  if (!step) return null;
  const people = told.get(event.id ?? '');
  return { ...step, toldPersonIds: people ?? ((step.toldCount ?? 0) > 0 ? null : []) };
}

/** The plan a PM job's screen renders: the machine's effective plan, or null when there is none (R3, R8). */
/** The job's report and, on a filed PM report, the places this login may sign (ADR 0276 rule 5). */
async function reportParts(
  client: PoolClient,
  ctx: { role: string; personId: string | null; shared?: boolean },
  row: Record<string, unknown>,
): Promise<{ report: report.StoredReport | null; pmSignable?: PmSignSlot[] }> {
  const stored = await report.loadReport(client, row.id as string);
  if (row.raised_channel !== 'pm' || row.status !== 'closed' || !stored?.pmReport)
    return { report: stored };
  // a report filed before sign-off was in the app has no places to sign (ADR 0276 rule 5)
  const signoffs = stored.pmReport.signoffs;
  return { report: stored, pmSignable: signoffs ? pmSignable(signoffs, ctx) : [] };
}

async function pmPlanForTicket(
  client: PoolClient,
  tenantId: string,
  row: Record<string, unknown>,
): Promise<ReturnType<typeof pmPlanForJob> | null> {
  const machineId = row.machine_id as string | null;
  if (row.raised_channel !== 'pm' || !machineId) return null;
  const plan = await planOfJob(client, tenantId, { ticketId: row.id as string, machineId });
  if (!plan) return null;
  // A filed report is read with the points it was filed on, whatever the list says now.
  const asked = (await report.loadReport(client, row.id as string))?.pmReport?.asked;
  const items = asked?.items ?? (await pmChecklistFor(client, tenantId, machineId, plan));
  return { ...pmPlanForJob(plan, items), ...(asked ? { title: asked.title } : {}) };
}

/** The crew's work intervals as the detail reply names them. */
function intervalRows(segments: domain.WorkSegment[]): object[] {
  return segments.map((segment) => ({
    personId: segment.personId,
    role: segment.role,
    startedAt: segment.startedAt,
    endedAt: segment.endedAt ?? null,
  }));
}

/** A breakdown's machine's average downtime per breakdown over the year before it; null without a machine or history. */
async function machineAverageOf(
  client: PoolClient,
  tenantId: string,
  ticket: domain.Ticket,
): Promise<{ downtimeMin: number; breakdowns: number } | null> {
  if (ticket.kind !== 'stopped' || !ticket.machineId) return null;
  const reports = await machineDowntimeReports(client, tenantId, {
    machineId: ticket.machineId,
    before: ticket.reportedAt,
    ticketId: ticket.id,
    timeZone: (await tenantInfo(client, tenantId)).time_zone,
  });
  return domain.machineAverageDowntime(reports);
}

type LoadedEvent = Awaited<ReturnType<typeof sql.loadEvents>>[number];

/** A follow-up task's "is the machine stopped?" answer, on the start that gave it (Bhaven's note D10). */
function machineStoppedOf(event: LoadedEvent): { machineStopped?: boolean } {
  const answer = event.payload?.machineStopped;
  return typeof answer === 'boolean' ? { machineStopped: answer } : {};
}

/** Who an assign or a transfer named (ADR 0162; Bhaven's demo note D4), or null. */
const toPersonOf = (event: LoadedEvent): string | null =>
  event.type === 'assign' || event.type === 'transfer'
    ? ((event.payload?.toPersonId as string | undefined) ?? null)
    : null;

/** The spare and the day back an update or a pause named (ADR 0297). */
const spareAndDayOf = (event: LoadedEvent) => ({
  spare: (event.payload?.spare as string | undefined) ?? null,
  expectedOn: (event.payload?.expectedOn as string | undefined) ?? null,
});

/** One event of a ticket's detail reply. */
function eventReply(event: LoadedEvent, told: Awaited<ReturnType<typeof toldByEscalationStep>>) {
  return {
    seq: event.seq,
    type: event.type,
    at: event.at,
    text: event.text,
    reason: event.reason ?? null,
    isVendor: event.isVendor ?? false,
    changes: (event as { changes?: unknown[] }).changes ?? null,
    escalation: escalationStep(event, told),
    escalationLevel:
      event.type === 'escalation_ack'
        ? ((event.payload?.level as string | undefined) ?? null)
        : null,
    task: (event.payload?.task as object | undefined) ?? null,
    toPersonId: toPersonOf(event),
    ...spareAndDayOf(event),
    ...machineStoppedOf(event),
    actingPersonId: event.actingPersonId,
    loginId: event.loginId,
  };
}

export async function detail(
  pool: Pool,
  request: FastifyRequest,
  reply: FastifyReply,
): Promise<void> {
  const ctx = await requireAuth(pool, request, reply);
  if (!ctx) return;
  const ticketId = (request.params as { id: string }).id;
  const payload = await withTenant(pool, ctx.tenantId, async (client) => {
    const row = await ticketRowById(client, ctx.tenantId, ticketId);
    if (!row) return null;
    const ticket = tm.rowToTicket(row as Record<string, unknown>);
    const events = await sql.loadEvents(client, ticketId);
    const segments = await sql.loadSegments(client, ticketId);
    const crew = await sql.loadCrew(client, ticketId);
    ticket.figures = detailFigures(row as Record<string, unknown>, ticket, events, segments);
    const told = await toldByEscalationStep(client, ctx.tenantId, ticketId);
    const projected = (
      await withTicketParts(client, { tenantId: ctx.tenantId, actor: ctx }, [row], () =>
        tm.ticketProjection(ticket, tm.rowExtras(row as Record<string, unknown>)),
      )
    )[0];
    return {
      ticket: { ...projected, lockout: await lockoutOf(client, ctx, ticketId) },
      events: events.map((event) => eventReply(event, told)),
      people: crew.map((member: domain.CrewMember) => ({
        personId: member.personId,
        role: member.role,
        leftAt: member.leftAt ?? null,
        leftReason: member.leftReason ?? null,
      })),
      ...(await taskParts(client, ctx.tenantId, row)),
      intervals: intervalRows(segments),
      ...(await reportParts(client, ctx, row as Record<string, unknown>)),
      pmPlan: await pmPlanForTicket(client, ctx.tenantId, row as Record<string, unknown>),
      ...(await plannedOnPm(client, ctx.tenantId, row as Record<string, unknown>)),
      pmDraft: await loadPmDraft(client, ctx.tenantId, ticketId),
      machineAverage: await machineAverageOf(client, ctx.tenantId, ticket),
    };
  });
  if (!payload) reply.code(404).send(apiError('not_found', 'Unknown ticket'));
  else reply.send(payload);
}
