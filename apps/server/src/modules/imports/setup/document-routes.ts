import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import type { Pool, PoolClient } from 'pg';
import {
  SETUP_DOCUMENT_STEPS,
  SETUP_MAX_BYTES,
  apiError,
  isSetupDocumentStep,
  setupReadOutputSchema,
  type AiSuggestPayload,
  type SetupDocumentResult,
} from '@uptimo/shared';
import {
  contract,
  idOrNotFound,
  jobDb,
  withTenant,
  type AppConfig,
  type AuthContext,
} from '../../../kernel/index.js';
import {
  AI_SUGGEST_QUEUE,
  aiConfigFromEnv,
  ensureAiQueue,
  gateRealCalls,
  latestSuggestion,
  type AiConfig,
  type StoredSuggestion,
} from '../../ai/index.js';
import { closeSetupDocument, insertSetupDocument, setupDocumentPages } from '../repo.js';
import { SETUP_READ_VERSION, pdfPages, tableOfRows } from './document.js';
import { storePreview } from './preview.js';

type Db = Pick<PoolClient, 'query'>;
type AdminOnly = (
  pool: Pool,
  request: FastifyRequest,
  reply: FastifyReply,
) => Promise<AuthContext | null>;

const OFF = 'Reading documents is off';
const WHY_NOT: Record<string, string> = {
  no_key: `${OFF}: this server has no AI key.`,
  no_residency: `${OFF}: the AI data-protection record is not filed yet.`,
  no_consent: `${OFF}: this plant has not recorded its consent for AI.`,
  cap_reached: `${OFF}: this plant has no monthly AI limit set.`,
};

/**
 * Whether a PDF can be read for this plant now. Only with a real key: the test provider reads nothing, and an
 * invented row must never reach a preview. Then the locks every AI call has (ADR 0007): the data-protection record
 * in production, the plant's consent, and in production its monthly limit.
 */
export async function documentReading(
  tx: Db,
  tenantId: string,
  ai: AiConfig = aiConfigFromEnv(process.env),
): Promise<{ available: boolean; reason: string | null }> {
  const off = (why: string) => ({ available: false, reason: WHY_NOT[why] ?? OFF });
  if (ai.apiKey === null) return off('no_key');
  if (ai.production && ai.residencyRecord === null) return off('no_residency');
  const gate = await gateRealCalls(tx, tenantId, ai, 'setup_read');
  return gate ? off(gate) : { available: true, reason: null };
}

/** A reader that has not answered after this long will not: three tries of 75 s and their waits are long over. */
const GIVE_UP_MS = 10 * 60_000;

const FAILED: Record<string, string> = {
  redaction_failed:
    'A name or number could not be removed from this document, so it was not sent to be read. Type the list into the template instead.',
  schema_invalid:
    'The document holds more rows than one reading returns, or the answer was unreadable. Split the document and upload a part.',
  provider_rejected: 'The reader declined this document. Type the list into the template instead.',
};
const FAILED_OTHER = 'The reader is not answering. Try again in a few minutes.';
const GONE = 'This document was already read or replaced. Upload it again.';

const whyFailed = (read: StoredSuggestion | null): string =>
  FAILED[read?.outcome ?? ''] ?? FAILED_OTHER;

/**
 * Where the reading stands. A reading that failed or ran out of time closes the document here and drops its page
 * text. One that is ready stays open until its preview is stored (`result`), so a failure in between loses nothing:
 * the next poll builds the preview again.
 */
async function readState(tx: PoolClient, tenantId: string, id: string) {
  const document = await setupDocumentPages(tx, id, true);
  if (!document || !isSetupDocumentStep(document.step)) return null;
  const read = await latestSuggestion(tx, tenantId, {
    feature: 'setup_read',
    type: 'import_batch',
    id,
  });
  const status = read?.status ?? 'none';
  const ended = status === 'ready' || status === 'failed';
  if (!ended && Date.now() - document.startedAt.getTime() <= GIVE_UP_MS)
    return { status: 'reading' as const };
  if (!read || status !== 'ready') {
    await closeSetupDocument(tx, id, false);
    return { status: 'failed' as const, problem: whyFailed(read) };
  }
  return { status: 'ready' as const, step: document.step, fileName: document.fileName, read };
}

async function result(
  pool: Pool,
  ctx: AuthContext,
  id: string,
): Promise<SetupDocumentResult | null> {
  const state = await withTenant(pool, ctx.tenantId, (tx) => readState(tx, ctx.tenantId, id));
  if (!state) return null;
  if (state.status === 'reading')
    return { status: 'reading', problem: null, preview: null, dropped: 0 };
  if (state.status === 'failed')
    return { status: 'failed', problem: state.problem, preview: null, dropped: 0 };
  const close = (read: boolean) =>
    withTenant(pool, ctx.tenantId, (tx) => closeSetupDocument(tx, id, read));
  const output = setupReadOutputSchema.safeParse(state.read.output);
  const table = output.success ? tableOfRows(state.step, output.data) : null;
  const dropped = output.success ? output.data.dropped : 0;
  if (!table || 'problem' in table) {
    await close(false);
    return {
      status: 'failed',
      problem: table ? table.problem : FAILED.schema_invalid!,
      preview: null,
      dropped,
    };
  }
  const preview = await storePreview(pool, ctx, {
    step: state.step,
    table,
    fileName: state.fileName,
  });
  await close(true);
  return { status: 'ready', problem: null, preview, dropped };
}

const fileName = (request: FastifyRequest): string | null => {
  const raw = request.headers['x-file-name'];
  if (typeof raw !== 'string' || raw === '') return null;
  try {
    return decodeURIComponent(raw).slice(0, 200);
  } catch {
    return null;
  }
};

async function upload(
  config: AppConfig,
  ctx: AuthContext,
  request: FastifyRequest,
  reply: FastifyReply,
) {
  const { step } = request.params as { step: string };
  if (!isSetupDocumentStep(step)) {
    reply.code(404).send(apiError('not_found', 'This list cannot be read from a document', 'step'));
    return;
  }
  const boss = config.jobBoss;
  const reading = await withTenant(config.pool, ctx.tenantId, (tx) =>
    documentReading(tx, ctx.tenantId),
  );
  if (!reading.available || !boss) {
    reply.code(409).send(apiError('conflict', reading.reason ?? OFF));
    return;
  }
  const bytes = Buffer.isBuffer(request.body) ? request.body : Buffer.alloc(0);
  const pages = await pdfPages(bytes);
  if ('problem' in pages) {
    reply.code(422).send(apiError('validation', pages.problem, 'file'));
    return;
  }
  await ensureAiQueue(boss);
  const documentId = await withTenant(config.pool, ctx.tenantId, async (tx) => {
    const id = await insertSetupDocument(tx, {
      tenantId: ctx.tenantId,
      step,
      fileName: fileName(request),
      pages,
    });
    const payload: AiSuggestPayload = {
      v: 1,
      tenantId: ctx.tenantId,
      feature: 'setup_read',
      subjectType: 'import_batch',
      subjectId: id,
      promptVersion: SETUP_READ_VERSION,
    };
    // Sent inside the transaction: the job exists only if the document does.
    await boss.send(AI_SUGGEST_QUEUE, payload, { db: jobDb(tx) });
    return id;
  });
  reply.send({ documentId, pages: pages.length });
}

export function registerDocumentRoutes(
  app: FastifyInstance,
  config: AppConfig,
  adminOnly: AdminOnly,
): void {
  const { pool } = config;
  void app.register((scope, _options, done) => {
    scope.addContentTypeParser(
      'application/pdf',
      { parseAs: 'buffer', bodyLimit: SETUP_MAX_BYTES },
      (_request, body, parsed) => parsed(null, body),
    );
    scope.post(
      '/api/v1/setup/:step/document',
      {
        bodyLimit: SETUP_MAX_BYTES,
        ...contract({ upload: ['application/pdf'], params: { step: SETUP_DOCUMENT_STEPS } }),
      },
      async (request, reply) => {
        const ctx = await adminOnly(pool, request, reply);
        if (ctx) await upload(config, ctx, request, reply);
      },
    );
    done();
  });
  app.get('/api/v1/setup/documents/:id', async (request, reply) => {
    const ctx = await adminOnly(pool, request, reply);
    if (!ctx) return;
    const { id } = request.params as { id: string };
    if (!idOrNotFound(reply, id, 'document')) return;
    const found = await result(pool, ctx, id);
    if (found) reply.send(found);
    else reply.code(409).send(apiError('conflict', GONE, 'id'));
  });
}
