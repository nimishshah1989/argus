import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import type { PoolClient } from 'pg';
import { canCorrect } from '@uptimo/domain';
import { apiError, editReportSchema, isUuid, type EditReportBody } from '@uptimo/shared';
import {
  contract,
  fieldProblem,
  refuse,
  ticketPartsAfterWrite,
  withTenant,
  type AppConfig,
} from '../../kernel/index.js';
import { peopleByIds, requireAuth } from '../identity/index.js';
import { actorOf } from '../plant/index.js';
import { audit } from '../ops/index.js';
import { projectTicket } from './list.js';
import type { Outcome } from './mapper.js';
import { failureCodeField } from './repo/failure-code.js';
import { ticketRowById } from './repo/list.js';
import { namesOn, reportForEdit, setNames, updateReport } from './repo/report-edit.js';

/** The audit line when the person gave no reason (ADR 0214: a reason is optional on this form). */
const NO_REASON = 'Edited from the breakdown form';
const MISSING = refuse(404, 'not_found', 'This breakdown has no report to edit');

class Refused extends Error {
  constructor(readonly outcome: Outcome) {
    super('refused');
  }
}

type Auth = NonNullable<Awaited<ReturnType<typeof requireAuth>>>;
interface EditTx {
  tx: PoolClient;
  auth: Auth;
  ticketId: string;
  body: EditReportBody;
  config: AppConfig;
}

/** Every person the edit names must be a person of this plant. */
async function checkPeople(tx: PoolClient, tenantId: string, edits: EditReportBody['report']) {
  const ids = [
    ...new Set([...(edits.doneByPersonIds ?? []), ...(edits.supportedByPersonIds ?? [])]),
  ];
  if (ids.length === 0) return;
  if ((await peopleByIds(tx, tenantId, ids)).length !== ids.length)
    throw new Refused(refuse(404, 'not_found', 'Unknown person', 'report.doneByPersonIds'));
}

/** The names in one role: set when the edit names the list, and what changed, for the audit trail. */
async function editNames(
  e: EditTx,
  reportId: string,
  role: 'done' | 'supported',
  wanted: string[] | undefined,
): Promise<{ before: string[]; after: string[] } | null> {
  if (wanted === undefined) return null;
  const before = await namesOn(e.tx, reportId, role);
  const after = [...new Set(wanted)].sort();
  if (before.join() === after.join()) return null;
  await setNames(e.tx, { tenantId: e.auth.tenantId, reportId, role, wanted: after });
  return { before, after };
}

async function writeEdit(e: EditTx): Promise<Outcome> {
  const { tx, auth, ticketId, body } = e;
  const report = await reportForEdit(tx, ticketId);
  if (!report) return MISSING;
  await checkPeople(tx, auth.tenantId, body.report);
  const fields = await updateReport(tx, report, body.report).catch((error: unknown) => {
    const field = failureCodeField(error);
    if (field)
      throw new Refused(refuse(422, 'validation', 'Not a code of this plant', 'report.maintCode'));
    throw error;
  });
  const reportId = report.id as string;
  const done = await editNames(e, reportId, 'done', body.report.doneByPersonIds);
  const supported = await editNames(e, reportId, 'supported', body.report.supportedByPersonIds);
  const now = new Date();
  await audit.record(tx, {
    tenantId: auth.tenantId,
    loginId: auth.loginId,
    action: 'ticket.report_edit',
    entity: 'ticket',
    entityId: ticketId,
    before: {
      ...fields.before,
      ...(done ? { doneBy: done.before } : {}),
      ...(supported ? { supportedBy: supported.before } : {}),
    },
    after: {
      ...fields.after,
      ...(done ? { doneBy: done.after } : {}),
      ...(supported ? { supportedBy: supported.after } : {}),
      actingPersonId: auth.personId,
      reason: body.reason?.trim() || NO_REASON,
    },
  });
  const parts = await ticketPartsAfterWrite(tx, {
    tenantId: auth.tenantId,
    ticketId,
    now,
    boss: e.config.jobBoss,
    command: 'report-edit',
    actor: auth,
  });
  const stored = await ticketRowById(tx, auth.tenantId, ticketId);
  return { status: 200, body: { ticket: { ...projectTicket(stored), ...parts } } };
}

async function putReport(config: AppConfig, request: FastifyRequest, reply: FastifyReply) {
  const auth = await requireAuth(config.pool, request, reply);
  if (!auth) return;
  if (!canCorrect(actorOf(auth))) {
    reply.code(403).send(apiError('forbidden', 'You do not have permission for this action'));
    return;
  }
  const parsed = editReportSchema.safeParse(request.body);
  if (!parsed.success) {
    const { status, body } = fieldProblem(parsed.error);
    reply.code(status).send(body);
    return;
  }
  const ticketId = (request.params as { id: string }).id;
  if (!isUuid(ticketId)) {
    reply.code(MISSING.status).send(MISSING.body);
    return;
  }
  const outcome = await withTenant(config.pool, auth.tenantId, (tx) =>
    writeEdit({ tx, auth, ticketId, body: parsed.data, config }),
  ).catch((error: unknown) => {
    if (error instanceof Refused) return error.outcome;
    throw error;
  });
  reply.code(outcome.status).send(outcome.body);
}

/**
 * PUT /api/v1/tickets/:id/report (Bhaven's review row 56, ADR 0214): an admin's edit of a breakdown's report from the
 * old platform's form, in one transaction with its audit line; the figures follow.
 */
export function registerReportEditRoutes(app: FastifyInstance, config: AppConfig): void {
  app.put('/api/v1/tickets/:id/report', contract({ body: editReportSchema }), (request, reply) =>
    putReport(config, request, reply),
  );
}
