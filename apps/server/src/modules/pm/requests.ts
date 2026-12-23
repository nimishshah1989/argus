import type { PmPlan } from '../plant/index.js';
import { randomUUID } from 'node:crypto';
import type { PoolClient } from 'pg';
import type { ActorContext } from '@uptimo/domain';
import { pmStage } from '@uptimo/domain/pm-lifecycle';
import {
  canAnswerPmRequest,
  canAskOnPm,
  pmTakesAnswer,
  pmTakesRequests,
} from '@uptimo/domain/pm-requests';
import {
  addDays,
  PM_FINISHED_DAYS,
  PM_HANDOVER_DAYS,
  PM_UPCOMING_DAYS,
  type PmHandover,
  type PmOccurrenceStage,
  type PmRequest,
  type PmRequestItem,
  type PmSignoffs,
  type PmStoredRequest,
  type PmUpcomingReply,
} from '@uptimo/shared';
import { refuse, type Refusal } from '../../kernel/index.js';
import { peopleByIds } from '../identity/index.js';
import { pmSignable, pmSignoffsOf, pmTicketFacts } from '../tickets/index.js';
import { FORBIDDEN, UNKNOWN } from './commands.js';
import { auditPm, type PmEnv } from './core.js';
import { assignmentsOf } from './repo/assignments.js';
import { occurrenceById, occurrencesByIds, type OccurrenceRow } from './repo/occurrences.js';
import { occurrenceIdOfTicket } from './repo/job-date.js';
import { requestsByOccurrence, saveRequests, upcomingIds } from './repo/requests.js';
import { pmContext } from './view.js';

const DAY_MS = 86_400_000;
const PM_OVER = refuse(409, 'conflict', 'This PM is over: it takes no new request');
const ANSWER_CLOSED = refuse(409, 'conflict', 'This PM is over: its answers no longer change');
const UNKNOWN_REQUEST = refuse(404, 'not_found', 'Unknown request', 'requestId');

/** Who asks, and in which plant's transaction. */
export interface Reader {
  client: PoolClient;
  tenantId: string;
  actor: ActorContext;
  /** The login as a signer: a shared phone never signs (ADR 0276 rule 5). */
  signer: { role: string; personId: string | null; shared?: boolean };
}

const peopleOf = (list: readonly PmStoredRequest[]): string[] =>
  list.flatMap((r) =>
    r.answeredByPersonId ? [r.byPersonId, r.answeredByPersonId] : [r.byPersonId],
  );

async function namesOf(
  client: PoolClient,
  tenantId: string,
  requests: readonly PmStoredRequest[],
): Promise<Map<string, string>> {
  const people = await peopleByIds(client, tenantId, [...new Set(peopleOf(requests))]);
  return new Map(people.map((person) => [person.id, person.name]));
}

const shown = (
  request: PmStoredRequest,
  names: ReadonlyMap<string, string>,
): Omit<PmRequest, 'canAnswer'> => ({
  id: request.id,
  text: request.text,
  by: names.get(request.byPersonId) ?? '',
  at: request.at,
  answer:
    request.answer !== null && request.answeredAt !== null
      ? {
          text: request.answer,
          by: names.get(request.answeredByPersonId ?? '') ?? '',
          at: request.answeredAt,
        }
      : null,
});

/** The stage of each date, as every PM screen names it, with its job's status: a raised job may not be started yet. */
async function stagesOf(
  { client, tenantId }: Reader,
  rows: readonly OccurrenceRow[],
): Promise<Map<string, { stage: PmOccurrenceStage; jobStatus?: string }>> {
  const planned = await assignmentsOf(
    client,
    tenantId,
    rows.map((row) => row.id),
  );
  const jobs = rows.flatMap((row) => (row.ticketId ? [row.ticketId] : []));
  const tickets = await pmTicketFacts(client, tenantId, jobs);
  return new Map(
    rows.map((row) => {
      const people = planned.filter((one) => one.occurrenceId === row.id).length;
      const jobStatus = tickets.get(row.ticketId ?? '')?.status;
      return [row.id, { stage: pmStage(row, people, jobStatus), ...(jobStatus && { jobStatus }) }];
    }),
  );
}

/** Who the machine waits for after its PM, and whether this login may take it back now. */
function handoverOf(ticketId: string, signoffs: PmSignoffs, signer: Reader['signer']): PmHandover {
  const { maintenance, production } = signoffs;
  return {
    ticketId,
    waitsFor: production ? null : maintenance ? 'production' : 'maintenance',
    taken: production ? { by: production.name, at: production.at } : null,
    canTake: pmSignable(signoffs, signer).includes('production'),
  };
}

/** The plan's title, and its PM type's name beside it when it has one (ADR 0278). */
const planWords = (plan: PmPlan | undefined): Pick<PmRequestItem, 'planTitle' | 'typeName'> => ({
  planTitle: plan?.title ?? '',
  ...(plan?.type ? { typeName: plan.type.name } : {}),
});

/** The dates with their requests, and what this login may write on each. One read per table for the whole list. */
async function itemsOf(reader: Reader, rows: readonly OccurrenceRow[]): Promise<PmRequestItem[]> {
  if (rows.length === 0) return [];
  const { client, tenantId, actor } = reader;
  const { machines, plans } = await pmContext(client, tenantId, rows);
  const stages = await stagesOf(reader, rows);
  const requests = await requestsByOccurrence(
    client,
    tenantId,
    rows.map((row) => row.id),
  );
  const names = await namesOf(client, tenantId, [...requests.values()].flat());
  const answers = canAnswerPmRequest(actor);
  const jobs = rows.flatMap((row) => (row.ticketId ? [row.ticketId] : []));
  const signed = await pmSignoffsOf(client, tenantId, jobs);
  return rows.map((row) => {
    const machine = machines.get(row.machineId);
    const plan = plans.get(row.planId);
    const { stage, ...job } = stages.get(row.id)!;
    const mine = requests.get(row.id) ?? [];
    const cell = machine?.cell ?? null;
    const signoffs = signed.get(row.ticketId ?? '');
    return {
      id: row.id,
      machineId: row.machineId,
      machineCode: machine?.code ?? '',
      cell,
      ...planWords(plan),
      plannedOn: row.plannedOn,
      doneOn: row.doneOn,
      stage,
      ...job,
      canAsk: canAskOnPm(actor, cell) && pmTakesRequests(stage, mine.length),
      handover: signoffs ? handoverOf(row.ticketId!, signoffs, reader.signer) : null,
      requests: mine.map((request) => ({
        ...shown(request, names),
        canAnswer: answers && pmTakesAnswer(stage, request),
      })),
    };
  });
}

/**
 * `GET /pm/upcoming`: the PMs of the next 30 days, the late ones, those finished in the last 14 days or not taken back
 * yet, and missed or cancelled ones with requests, by planned day. A login with a cell reads only that cell's machines.
 */
export async function upcomingFor(
  reader: Reader,
  at: { today: string; now: Date },
): Promise<PmUpcomingReply> {
  const { client, tenantId, actor } = reader;
  const ids = await upcomingIds(client, tenantId, {
    through: addDays(at.today, PM_UPCOMING_DAYS),
    doneSince: addDays(at.today, -PM_HANDOVER_DAYS),
    changedSince: new Date(at.now.getTime() - PM_FINISHED_DAYS * DAY_MS),
  });
  const all = await itemsOf(reader, await occurrencesByIds(client, tenantId, ids));
  const cell = actor.cell ?? null;
  const finishedSince = addDays(at.today, -PM_FINISHED_DAYS);
  const current = (item: PmRequestItem) =>
    item.doneOn === null ||
    item.doneOn >= finishedSince ||
    (item.handover?.waitsFor ?? null) !== null;
  const items = all.filter((item) => (cell === null || item.cell === cell) && current(item));
  return { today: at.today, days: PM_UPCOMING_DAYS, cell, items };
}

/** `GET /pm/requests`: one PM with its requests, by its job or its date; null when there is no such planned PM. */
export async function requestItemFor(
  reader: Reader,
  by: { ticketId?: string; occurrenceId?: string },
): Promise<PmRequestItem | null> {
  const { client, tenantId } = reader;
  const id = by.ticketId
    ? await occurrenceIdOfTicket(client, tenantId, by.ticketId)
    : (by.occurrenceId ?? null);
  const row = id ? await occurrenceById(client, tenantId, id) : null;
  return row ? ((await itemsOf(reader, [row]))[0] ?? null) : null;
}

/** A PM job's requests with their answers, as its report prints them (ADR 0276's sheet). */
export async function requestsOfTicket(
  client: PoolClient,
  tenantId: string,
  ticketId: string,
): Promise<Omit<PmRequest, 'canAnswer'>[]> {
  const id = await occurrenceIdOfTicket(client, tenantId, ticketId);
  if (!id) return [];
  const requests = (await requestsByOccurrence(client, tenantId, [id])).get(id) ?? [];
  const names = await namesOf(client, tenantId, requests);
  return requests.map((request) => shown(request, names));
}

/** One date with its row locked, its machine's cell, its stage and its requests: what both writes decide on. */
async function lockedDate(reader: Reader, id: string) {
  const { client, tenantId } = reader;
  const row = await occurrenceById(client, tenantId, id, 'update');
  if (!row) return null;
  const { machines } = await pmContext(client, tenantId, [row]);
  return {
    row,
    cell: machines.get(row.machineId)?.cell ?? null,
    stage: (await stagesOf(reader, [row])).get(row.id)!.stage,
    requests: (await requestsByOccurrence(client, tenantId, [row.id])).get(row.id) ?? [],
  };
}

/** Production writes a request. The same words sent twice by one person (a retry) stay one request. */
export async function addRequest(
  env: PmEnv,
  reader: Reader,
  input: { id: string; personId: string; text: string },
): Promise<PmRequestItem | Refusal> {
  const date = await lockedDate(reader, input.id);
  if (!date) return UNKNOWN;
  if (!canAskOnPm(reader.actor, date.cell)) return FORBIDDEN;
  const again = date.requests.some(
    (r) => r.answer === null && r.byPersonId === input.personId && r.text === input.text,
  );
  if (!again) {
    if (!pmTakesRequests(date.stage, date.requests.length)) return PM_OVER;
    const request: PmStoredRequest = {
      id: randomUUID(),
      text: input.text,
      byPersonId: input.personId,
      at: env.now.toISOString(),
      answer: null,
      answeredByPersonId: null,
      answeredAt: null,
    };
    await saveRequests(reader.client, reader.tenantId, input.id, [...date.requests, request]);
    await auditPm(reader.client, env, {
      id: input.id,
      action: 'request',
      before: null,
      after: { requestId: request.id },
    });
  }
  return (await itemsOf(reader, [date.row]))[0]!;
}

/** Maintenance answers a request, or corrects its answer while the PM is still open. */
export async function answerRequest(
  env: PmEnv,
  reader: Reader,
  input: { id: string; requestId: string; personId: string; answer: string },
): Promise<PmRequestItem | Refusal> {
  if (!canAnswerPmRequest(reader.actor)) return FORBIDDEN;
  const date = await lockedDate(reader, input.id);
  if (!date) return UNKNOWN;
  const request = date.requests.find((r) => r.id === input.requestId.toLowerCase());
  if (!request) return UNKNOWN_REQUEST;
  if (!pmTakesAnswer(date.stage, request)) return ANSWER_CLOSED;
  const answered: PmStoredRequest = {
    ...request,
    answer: input.answer,
    answeredByPersonId: input.personId,
    answeredAt: env.now.toISOString(),
  };
  await saveRequests(
    reader.client,
    reader.tenantId,
    input.id,
    date.requests.map((r) => (r.id === request.id ? answered : r)),
  );
  await auditPm(reader.client, env, {
    id: input.id,
    action: 'request_answer',
    before: null,
    after: { requestId: request.id },
  });
  return (await itemsOf(reader, [date.row]))[0]!;
}
