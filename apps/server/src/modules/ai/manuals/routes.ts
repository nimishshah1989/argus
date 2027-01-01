import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import type { Pool, PoolClient } from 'pg';
import { canAskManual, canManageManuals } from '@uptimo/domain';
import {
  MANUAL_MAX_BYTES,
  apiError,
  askManualBodySchema,
  manualAnswerOutputV1Schema,
  manualHelpedBodySchema,
  manualUploadQuerySchema,
  type AiSuggestPayload,
  type ManualAnswerReply,
  type ManualQuestion,
} from '@uptimo/shared';
import {
  contract,
  fieldProblem,
  idOrNotFound,
  jobDb,
  withTenant,
  type AppConfig,
  type AuthContext,
} from '../../../kernel/index.js';
import { insertFileRow } from '../../files/index.js';
import { requireAuth } from '../../identity/index.js';
import { actorOf, forbidden, machineFamily } from '../../plant/index.js';
import { refsByIds } from '../../tickets/index.js';
import type { AiConfig } from '../config.js';
import { ensureAiQueue } from '../queue.js';
import { latestSuggestion, type StoredSuggestion } from '../repo.js';
import {
  allDocuments,
  documentById,
  documentsForMachine,
  insertDocument,
  insertQuestion,
  questionById,
  questionsForMachine,
  setHelped,
  type QuestionRow,
} from '../repo/manuals.js';
import { AI_SUGGEST_QUEUE, gateRealCalls } from '../suggest.js';
import { MANUAL_PROMPT_VERSION } from './features.js';
import { DOCUMENT_INGEST_QUEUE, ensureIngestQueue } from './ingest.js';
import { manualOf } from './manual-view.js';
import { modelKey } from '@uptimo/shared/machine-specs';

type Db = Pick<PoolClient, 'query'>;

/** A job silent this long is dead (the longest wait between tries is 10 minutes plus the claim lease). */
const STALE_MS = 15 * 60_000;
const OFF = 'Asking the manual is off';
const WHY_OFF: Record<string, string> = {
  no_key: `${OFF}: this server has no AI key.`,
  no_residency: `${OFF}: the AI data-protection record is not filed yet.`,
  no_consent: `${OFF}: this plant has not recorded its consent for AI.`,
  cap_reached: `${OFF}: this plant has no monthly AI limit set.`,
};

/** Where a stored answer stands; `askedAt` lets a question whose job has not started yet read as pending. */
export function answerReply(
  stored: StoredSuggestion | null,
  askedAt: Date | null,
  now: Date,
): ManualAnswerReply {
  const fresh = (at: Date) => now.getTime() - at.getTime() <= STALE_MS;
  if (!stored)
    return askedAt && fresh(askedAt)
      ? { state: 'pending', answer: null }
      : { state: askedAt ? 'failed' : 'none', answer: null };
  if (stored.status === 'running' || stored.status === 'retry_wait')
    return fresh(stored.updatedAt)
      ? { state: 'pending', answer: null }
      : { state: 'failed', answer: null };
  const parsed = manualAnswerOutputV1Schema.safeParse(stored.output);
  if (stored.status === 'failed' || !parsed.success) return { state: 'failed', answer: null };
  return { state: 'ready', answer: { ...parsed.data, sample: stored.modelRef === 'fake' } };
}

async function questionOf(tx: Db, tenantId: string, q: QuestionRow): Promise<ManualQuestion> {
  const stored = await latestSuggestion(tx, tenantId, {
    feature: 'manual_answer',
    type: 'document_question',
    id: q.id,
  });
  return {
    id: q.id,
    machineId: q.machineId,
    ticketId: q.ticketId,
    question: q.question,
    askedAt: q.createdAt.toISOString(),
    helped: q.helped,
    reply: answerReply(stored, q.createdAt, new Date()),
  };
}

/** Why asking is off for this plant now, or null. With no key outside production the test provider answers. */
async function askingOff(tx: Db, tenantId: string, ai: AiConfig): Promise<string | null> {
  if (ai.production && ai.apiKey === null) return WHY_OFF.no_key!;
  if (ai.production && ai.residencyRecord === null) return WHY_OFF.no_residency!;
  const gate = await gateRealCalls(tx, tenantId, ai, 'manual_answer');
  return gate ? (WHY_OFF[gate] ?? OFF) : null;
}

const fileName = (request: FastifyRequest): string => {
  const raw = request.headers['x-file-name'];
  try {
    return typeof raw === 'string' && raw !== ''
      ? decodeURIComponent(raw).slice(0, 200)
      : 'manual.pdf';
  } catch {
    return 'manual.pdf';
  }
};

async function upload(
  config: AppConfig,
  ctx: AuthContext,
  request: FastifyRequest,
  reply: FastifyReply,
) {
  const query = manualUploadQuerySchema.safeParse(request.query);
  if (!query.success) {
    const { status, body } = fieldProblem(query.error);
    return reply.code(status).send(body);
  }
  const bytes = Buffer.isBuffer(request.body) ? request.body : Buffer.alloc(0);
  if (bytes.subarray(0, 5).toString('latin1') !== '%PDF-')
    return reply.code(422).send(apiError('validation', 'Choose the manual as a PDF file.', 'file'));
  const boss = config.jobBoss;
  if (!boss)
    return reply.code(409).send(apiError('conflict', 'Manuals cannot be read on this server.'));
  await ensureIngestQueue(boss);
  const { title, make, model, machineId, kind } = query.data;
  const names = (query.data.models ?? '')
    .split(',')
    .map((m) => m.trim())
    .filter((m) => m !== '');
  const modelKeys = [...new Set(names.map(modelKey))].filter((k) => k !== '').slice(0, 20);
  const made = await withTenant(config.pool, ctx.tenantId, async (tx) => {
    if (machineId && !(await machineFamily(tx, ctx.tenantId, machineId))) return null;
    const fileId = await insertFileRow(tx as PoolClient, {
      tenantId: ctx.tenantId,
      kind: 'manual',
      key: `manuals/${crypto.randomUUID()}/${fileName(request).replace(/[^\w.-]+/g, '_')}`,
      mime: 'application/pdf',
      bytes,
      content: bytes,
      uploadedBy: ctx.personId,
    });
    const id = await insertDocument(tx, {
      tenantId: ctx.tenantId,
      fileId,
      title,
      make: machineId ? null : (make ?? null),
      model: machineId ? null : (model ?? names[0] ?? null),
      machineId: machineId ?? null,
      loginId: ctx.loginId,
      modelKeys: machineId ? [] : modelKeys,
      kind: kind ?? null,
    });
    // Sent inside the transaction: the job exists only if the manual does.
    await boss.send(
      DOCUMENT_INGEST_QUEUE,
      { tenantId: ctx.tenantId, documentId: id },
      { db: jobDb(tx as PoolClient) },
    );
    return documentById(tx, ctx.tenantId, id);
  });
  if (!made) return reply.code(404).send(apiError('not_found', 'Unknown machine', 'machineId'));
  return reply.code(201).send(manualOf(made));
}

interface Asking {
  config: AppConfig;
  ai: AiConfig;
  ctx: AuthContext;
  machineId: string;
}

async function ask(
  { config, ai, ctx, machineId }: Asking,
  request: FastifyRequest,
  reply: FastifyReply,
) {
  const body = askManualBodySchema.safeParse(request.body);
  if (!body.success) {
    const { status, body: problem } = fieldProblem(body.error);
    return reply.code(status).send(problem);
  }
  const boss = config.jobBoss;
  const done = await withTenant(config.pool, ctx.tenantId, async (tx) => {
    const family = await machineFamily(tx, ctx.tenantId, machineId);
    if (!family) return { status: 404, body: apiError('not_found', 'Unknown machine', 'id') };
    const { ticketId } = body.data;
    if (ticketId && (await refsByIds(tx, ctx.tenantId, [ticketId])).size === 0)
      return { status: 404, body: apiError('not_found', 'Unknown ticket', 'ticketId') };
    const docs = await documentsForMachine(tx, ctx.tenantId, {
      machineId,
      make: family.machine.make ?? null,
      model: family.machine.model ?? null,
    });
    if (!docs.some((d) => d.status === 'ready'))
      return {
        status: 409,
        body: apiError('conflict', 'This machine has no manual that has been read yet.'),
      };
    const off = await askingOff(tx, ctx.tenantId, ai);
    // Written answers off for this company (no consent, key or limit) has its own code, so the screen can say so.
    if (off) return { status: 409, body: apiError('not_configured', off) };
    if (!boss) return { status: 409, body: apiError('conflict', OFF) };
    const q = await insertQuestion(tx, {
      tenantId: ctx.tenantId,
      machineId,
      ticketId: ticketId ?? null,
      question: body.data.question,
      loginId: ctx.loginId,
    });
    await ensureAiQueue(boss);
    const payload: AiSuggestPayload = {
      v: 1,
      tenantId: ctx.tenantId,
      feature: 'manual_answer',
      subjectType: 'document_question',
      subjectId: q.id,
      promptVersion: MANUAL_PROMPT_VERSION,
    };
    await boss.send(AI_SUGGEST_QUEUE, payload, { db: jobDb(tx as PoolClient) });
    return { status: 201, body: await questionOf(tx, ctx.tenantId, q) };
  });
  return reply.code(done.status).send(done.body);
}

async function asker(
  pool: Pool,
  request: FastifyRequest,
  reply: FastifyReply,
): Promise<AuthContext | null> {
  const ctx = await requireAuth(pool, request, reply);
  if (!ctx) return null;
  if (!canAskManual(actorOf(ctx))) {
    forbidden(reply);
    return null;
  }
  return ctx;
}

function registerReads(app: FastifyInstance, pool: Pool): void {
  app.get('/api/v1/manuals', async (request, reply) => {
    const ctx = await asker(pool, request, reply);
    if (!ctx) return;
    const { machineId } = request.query as { machineId?: string };
    if (machineId !== undefined && !idOrNotFound(reply, machineId, 'machine')) return;
    const docs = await withTenant(pool, ctx.tenantId, async (tx) => {
      if (!machineId) return allDocuments(tx, ctx.tenantId);
      const family = await machineFamily(tx, ctx.tenantId, machineId);
      if (!family) return null;
      const m = family.machine;
      return documentsForMachine(tx, ctx.tenantId, {
        machineId,
        make: m.make ?? null,
        model: m.model ?? null,
      });
    });
    if (!docs) return reply.code(404).send(apiError('not_found', 'Unknown machine', 'machineId'));
    return reply.send({ manuals: docs.map(manualOf) });
  });
  app.get('/api/v1/manuals/:id', async (request, reply) => {
    const ctx = await asker(pool, request, reply);
    if (!ctx) return;
    const { id } = request.params as { id: string };
    if (!idOrNotFound(reply, id, 'manual')) return;
    const doc = await withTenant(pool, ctx.tenantId, (tx) => documentById(tx, ctx.tenantId, id));
    if (!doc) return reply.code(404).send(apiError('not_found', 'Unknown manual', 'id'));
    return reply.send(manualOf(doc));
  });
}

/** What a reader says about an answer: it helped or it did not. */
const HELPED = contract({ body: manualHelpedBodySchema });

function registerQuestions(app: FastifyInstance, pool: Pool): void {
  app.get('/api/v1/machines/:id/manual-questions', async (request, reply) => {
    const ctx = await asker(pool, request, reply);
    if (!ctx) return;
    const { id } = request.params as { id: string };
    if (!idOrNotFound(reply, id, 'machine')) return;
    const list = await withTenant(pool, ctx.tenantId, async (tx) => {
      if (!(await machineFamily(tx, ctx.tenantId, id))) return null;
      const rows = await questionsForMachine(tx, ctx.tenantId, id, 20);
      return Promise.all(rows.map((q) => questionOf(tx, ctx.tenantId, q)));
    });
    if (!list) return reply.code(404).send(apiError('not_found', 'Unknown machine', 'id'));
    return reply.send({ questions: list });
  });
  app.get('/api/v1/manual-questions/:id', async (request, reply) => {
    const ctx = await asker(pool, request, reply);
    if (!ctx) return;
    const { id } = request.params as { id: string };
    if (!idOrNotFound(reply, id, 'question')) return;
    const found = await withTenant(pool, ctx.tenantId, async (tx) => {
      const q = await questionById(tx, ctx.tenantId, id);
      return q ? questionOf(tx, ctx.tenantId, q) : null;
    });
    if (!found) return reply.code(404).send(apiError('not_found', 'Unknown question', 'id'));
    return reply.send(found);
  });
  app.put('/api/v1/manual-questions/:id/helped', HELPED, async (request, reply) => {
    const ctx = await asker(pool, request, reply);
    if (!ctx) return;
    const { id } = request.params as { id: string };
    if (!idOrNotFound(reply, id, 'question')) return;
    const body = manualHelpedBodySchema.safeParse(request.body);
    if (!body.success) {
      const { status, body: problem } = fieldProblem(body.error);
      return reply.code(status).send(problem);
    }
    const set = await withTenant(pool, ctx.tenantId, (tx) =>
      setHelped(tx, ctx.tenantId, { id, loginId: ctx.loginId, helped: body.data.helped }),
    );
    if (!set) return reply.code(404).send(apiError('not_found', 'Unknown question', 'id'));
    return reply.code(204).send();
  });
  app.get('/api/v1/tickets/:id/manual-hint', async (request, reply) => {
    const ctx = await asker(pool, request, reply);
    if (!ctx) return;
    const { id } = request.params as { id: string };
    if (!idOrNotFound(reply, id, 'ticket')) return;
    const found = await withTenant(pool, ctx.tenantId, async (tx) => {
      if ((await refsByIds(tx, ctx.tenantId, [id])).size === 0) return null;
      const stored = await latestSuggestion(tx, ctx.tenantId, {
        feature: 'manual_hint',
        type: 'ticket',
        id,
      });
      return answerReply(stored, null, new Date());
    });
    if (!found) return reply.code(404).send(apiError('not_found', 'Unknown ticket', 'id'));
    return reply.send(found);
  });
}

/**
 * Machine manuals (ADR 0165). Upload (`manuals.manage`) takes the PDF as the body; the rest is `manuals.ask`.
 * The PDF itself is served by a later step with the viewer.
 */
export function registerManualRoutes(app: FastifyInstance, config: AppConfig, ai: AiConfig): void {
  const { pool } = config;
  void app.register((scope, _options, done) => {
    scope.addContentTypeParser(
      'application/pdf',
      { parseAs: 'buffer', bodyLimit: MANUAL_MAX_BYTES },
      (_request, body, parsed) => parsed(null, body),
    );
    scope.post(
      '/api/v1/manuals',
      {
        bodyLimit: MANUAL_MAX_BYTES,
        ...contract({ upload: ['application/pdf'], query: manualUploadQuerySchema }),
      },
      async (request, reply) => {
        const ctx = await requireAuth(pool, request, reply);
        if (!ctx) return;
        if (!canManageManuals(actorOf(ctx))) return forbidden(reply);
        await upload(config, ctx, request, reply);
      },
    );
    done();
  });
  app.post(
    '/api/v1/machines/:id/manual-questions',
    contract({ body: askManualBodySchema }),
    async (request, reply) => {
      const ctx = await asker(pool, request, reply);
      if (!ctx) return;
      const { id } = request.params as { id: string };
      if (!idOrNotFound(reply, id, 'machine')) return;
      await ask({ config, ai, ctx, machineId: id }, request, reply);
    },
  );
  registerReads(app, pool);
  registerQuestions(app, pool);
}
