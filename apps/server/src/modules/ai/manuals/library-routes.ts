import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import type { Pool, PoolClient } from 'pg';
import { canAskManual, canManageManuals } from '@uptimo/domain';
import {
  apiError,
  manualPageCheckBodySchema,
  manualPatchBodySchema,
  manualRowBodySchema,
  manualSearchQuerySchema,
  type ManualHit,
  type ManualSearchReply,
} from '@uptimo/shared';
import { modelKey } from '@uptimo/shared/machine-specs';
import {
  contract,
  fieldProblem,
  idOrNotFound,
  jobDb,
  withTenant,
  type AppConfig,
  type AuthContext,
} from '../../../kernel/index.js';
import { requireAuth } from '../../identity/index.js';
import { actorOf, forbidden, machineFamily } from '../../plant/index.js';
import { pdfTicketRow } from '../../tickets/index.js';
import {
  checkPage,
  pagePicture,
  pagesOf,
  pagesWithPicture,
  pageText,
  setWithheld,
  updateDocument,
  withheldRows,
} from '../repo/library-admin.js';
import { clearVectors, pageTexts, replaceChunks, type LibraryHit } from '../repo/library.js';
import { documentById, documentsForMachine } from '../repo/manuals.js';
import { registerCardRoutes } from './card-routes.js';
import { codesAsked } from './codes.js';
import { chunksOf } from './library.js';
import { manualOf } from './manual-view.js';
import type { Reader } from './reader.js';
import { registerReadAgain } from './read-again.js';
import { BATCH_JOB, EMBED_QUEUE } from './reading-jobs.js';
import {
  embedQuestion,
  isFound,
  mergedWords,
  searchLibrary,
  type LibraryResult,
} from './search.js';

type Db = Pick<PoolClient, 'query'>;

const SHOWN = 8;

async function who(
  pool: Pool,
  request: FastifyRequest,
  reply: FastifyReply,
  need: 'ask' | 'manage',
): Promise<AuthContext | null> {
  const ctx = await requireAuth(pool, request, reply);
  if (!ctx) return null;
  const actor = actorOf(ctx);
  if (need === 'ask' ? !canAskManual(actor) : !canManageManuals(actor)) {
    forbidden(reply);
    return null;
  }
  return ctx;
}

const problemReply = (reply: FastifyReply, error: Parameters<typeof fieldProblem>[0]) => {
  const { status, body } = fieldProblem(error);
  return reply.code(status).send(body);
};

async function readyManuals(tx: Db, tenantId: string, machineId: string) {
  const family = await machineFamily(tx, tenantId, machineId);
  if (!family) return null;
  const m = family.machine;
  const docs = (
    await documentsForMachine(tx, tenantId, {
      machineId,
      make: m.make ?? null,
      model: m.model ?? null,
    })
  ).filter((d) => d.status === 'ready');
  return { ids: docs.map((d) => d.id), words: mergedWords(docs.map((d) => d.words)) };
}

async function hitsOf(
  tx: Db,
  tenantId: string,
  hits: LibraryHit[],
  extra: LibraryResult['hits'] = [],
) {
  const pictures = await pagesWithPicture(tx, tenantId, hits);
  const meta = new Map(extra.map((h) => [h.id, h]));
  return hits.map((h): ManualHit => ({
    id: h.id,
    documentId: h.documentId,
    title: h.title,
    page: h.page,
    kind: h.kind,
    code: h.code,
    section: h.section,
    text: h.body,
    by: meta.get(h.id)?.by ?? ['code'],
    similarity: meta.get(h.id)?.similarity ?? null,
    picture: pictures.has(`${h.documentId}:${h.page}`),
  }));
}

async function search(
  tx: Db,
  tenantId: string,
  manuals: { ids: string[]; words: Record<string, string> },
  asked: { text: string; vector: number[] | null },
): Promise<ManualSearchReply> {
  const { text, vector } = asked;
  // The vector was made before the transaction; a failed one is not tried again here.
  const result = await searchLibrary(tx, tenantId, null, {
    documentIds: manuals.ids,
    text,
    words: manuals.words,
    limit: SHOWN,
    vector,
  });
  return {
    found: isFound(result),
    manuals: manuals.ids.length,
    meaning: result.best !== null,
    hits: await hitsOf(tx, tenantId, result.hits, result.hits),
  };
}

function registerSearch(app: FastifyInstance, pool: Pool, reader: Reader | null): void {
  app.get(
    '/api/v1/machines/:id/manual-search',
    contract({ query: manualSearchQuerySchema }),
    async (request, reply) => {
      const ctx = await who(pool, request, reply, 'ask');
      if (!ctx) return;
      const { id } = request.params as { id: string };
      if (!idOrNotFound(reply, id, 'machine')) return;
      const q = manualSearchQuerySchema.safeParse(request.query);
      if (!q.success) return problemReply(reply, q.error);
      // The question's vector is made before the transaction, so no database work waits on the reader.
      const vector = reader ? await embedQuestion(reader, q.data.q) : null;
      const out = await withTenant(pool, ctx.tenantId, async (tx) => {
        const manuals = await readyManuals(tx, ctx.tenantId, id);
        return manuals && search(tx, ctx.tenantId, manuals, { text: q.data.q, vector });
      });
      if (!out) return reply.code(404).send(apiError('not_found', 'Unknown machine', 'id'));
      return reply.send(out);
    },
  );
  app.get('/api/v1/tickets/:id/manual-search', async (request, reply) => {
    const ctx = await who(pool, request, reply, 'ask');
    if (!ctx) return;
    const { id } = request.params as { id: string };
    if (!idOrNotFound(reply, id, 'ticket')) return;
    const ticket = await withTenant(
      pool,
      ctx.tenantId,
      async (tx) => (await pdfTicketRow(tx, ctx.tenantId, id))[0],
    );
    if (!ticket) return reply.code(404).send(apiError('not_found', 'Unknown ticket', 'id'));
    const problem = String(ticket.problem ?? '');
    const empty = { alarms: [], search: { found: false, manuals: 0, meaning: false, hits: [] } };
    if (!ticket.machine_id || problem.trim().length < 2) return reply.send(empty);
    const vector = reader ? await embedQuestion(reader, problem) : null;
    const out = await withTenant(pool, ctx.tenantId, async (tx) => {
      const manuals = await readyManuals(tx, ctx.tenantId, ticket.machine_id as string);
      if (!manuals || manuals.ids.length === 0) return empty;
      const found = await search(tx, ctx.tenantId, manuals, { text: problem, vector });
      const asked = new Set(codesAsked(problem));
      const alarms = found.hits
        .filter((h) => h.kind === 'alarm' && h.code !== null && asked.has(h.code))
        .slice(0, 4);
      return { alarms, search: found };
    });
    return reply.send(out);
  });
}

function pageParams(
  request: FastifyRequest,
  reply: FastifyReply,
): { id: string; page: number } | null {
  const { id, page } = request.params as { id: string; page: string };
  if (!idOrNotFound(reply, id, 'manual')) return null;
  const n = Number(page);
  if (!Number.isInteger(n) || n < 1 || n > 5000) {
    reply.code(404).send(apiError('not_found', 'Unknown page', 'page'));
    return null;
  }
  return { id, page: n };
}

function registerPages(app: FastifyInstance, pool: Pool): void {
  app.get('/api/v1/manuals/:id/pages', async (request, reply) => {
    const ctx = await who(pool, request, reply, 'manage');
    if (!ctx) return;
    const { id } = request.params as { id: string };
    if (!idOrNotFound(reply, id, 'manual')) return;
    const pages = await withTenant(pool, ctx.tenantId, async (tx) =>
      (await documentById(tx, ctx.tenantId, id)) ? pagesOf(tx, ctx.tenantId, id) : null,
    );
    if (!pages) return reply.code(404).send(apiError('not_found', 'Unknown manual', 'id'));
    return reply.send({
      pages: pages.map((p) => ({ ...p, checkedAt: p.checkedAt?.toISOString() ?? null })),
    });
  });
  app.get('/api/v1/manuals/:id/pages/:page', async (request, reply) => {
    const ctx = await who(pool, request, reply, 'manage');
    if (!ctx) return;
    const at = pageParams(request, reply);
    if (!at) return;
    const text = await withTenant(pool, ctx.tenantId, (tx) =>
      pageText(tx, ctx.tenantId, at.id, at.page),
    );
    if (text === null) return reply.code(404).send(apiError('not_found', 'Unknown page', 'page'));
    return reply.send({ page: at.page, text });
  });
  // Anyone who may ask may open a page's picture, except a page with a withheld row: only a manager sees that.
  app.get('/api/v1/manuals/:id/pages/:page/picture', async (request, reply) => {
    const ctx = await who(pool, request, reply, 'ask');
    if (!ctx) return;
    const at = pageParams(request, reply);
    if (!at) return;
    const picture = await withTenant(pool, ctx.tenantId, (tx) =>
      pagePicture(tx, ctx.tenantId, at.id, at.page),
    );
    if (!picture)
      return reply.code(404).send(apiError('not_found', 'No picture of this page', 'page'));
    if (picture.withheld && !canManageManuals(actorOf(ctx))) return forbidden(reply);
    return reply
      .header('content-type', picture.type)
      .header('cache-control', 'private, max-age=86400')
      .send(picture.image);
  });
}

/**
 * Cuts a manual's rows again from its pages (or only clears their vectors) and queues the vectors in the same
 * transaction, so the job never runs before the new rows are there.
 */
async function recut(
  config: AppConfig,
  tx: Db,
  ids: { tenantId: string; id: string },
  pages: boolean,
): Promise<void> {
  const { tenantId, id } = ids;
  if (pages) await replaceChunks(tx, tenantId, id, chunksOf(await pageTexts(tx, tenantId, id)));
  else await clearVectors(tx, tenantId, id);
  if (config.jobBoss)
    await config.jobBoss.send(
      EMBED_QUEUE,
      { tenantId, documentId: id },
      { ...BATCH_JOB, db: jobDb(tx as PoolClient) },
    );
}

function registerCheck(app: FastifyInstance, config: AppConfig): void {
  const { pool } = config;
  app.put(
    '/api/v1/manuals/:id/pages/:page/check',
    contract({ body: manualPageCheckBodySchema }),
    async (request, reply) => {
      const ctx = await who(pool, request, reply, 'manage');
      if (!ctx) return;
      const at = pageParams(request, reply);
      if (!at) return;
      const body = manualPageCheckBodySchema.safeParse(request.body ?? {});
      if (!body.success) return problemReply(reply, body.error);
      const text = await withTenant(pool, ctx.tenantId, async (tx) => {
        const ok = await checkPage(tx, ctx.tenantId, {
          documentId: at.id,
          page: at.page,
          loginId: ctx.loginId,
          text: body.data.text,
        });
        if (!ok) return null;
        if (body.data.text !== undefined)
          await recut(config, tx, { tenantId: ctx.tenantId, id: at.id }, true);
        return pageText(tx, ctx.tenantId, at.id, at.page);
      });
      if (text === null) return reply.code(404).send(apiError('not_found', 'Unknown page', 'page'));
      return reply.send({ page: at.page, text });
    },
  );
  app.patch(
    '/api/v1/manuals/:id',
    contract({ body: manualPatchBodySchema }),
    async (request, reply) => {
      const ctx = await who(pool, request, reply, 'manage');
      if (!ctx) return;
      const { id } = request.params as { id: string };
      if (!idOrNotFound(reply, id, 'manual')) return;
      const body = manualPatchBodySchema.safeParse(request.body);
      if (!body.success) return problemReply(reply, body.error);
      const { title, kind, models, words } = body.data;
      const keys = models && [...new Set(models.map(modelKey))].filter((k) => k !== '');
      const doc = await withTenant(pool, ctx.tenantId, async (tx) => {
        const ok = await updateDocument(tx, ctx.tenantId, id, {
          title,
          kind,
          modelKeys: keys,
          words,
        });
        if (!ok) return null;
        // New word pairs change what each passage's vector holds.
        // Saving words also cuts the rows again, so a reading fix reaches a manual read before it (2 Jan 2027).
        if (words !== undefined) await recut(config, tx, { tenantId: ctx.tenantId, id }, true);
        return documentById(tx, ctx.tenantId, id);
      });
      if (!doc) return reply.code(404).send(apiError('not_found', 'Unknown manual', 'id'));
      return reply.send(manualOf(doc));
    },
  );
}

function registerWithheld(app: FastifyInstance, config: AppConfig): void {
  const { pool } = config;
  app.get('/api/v1/manuals/:id/withheld', async (request, reply) => {
    const ctx = await who(pool, request, reply, 'manage');
    if (!ctx) return;
    const { id } = request.params as { id: string };
    if (!idOrNotFound(reply, id, 'manual')) return;
    const rows = await withTenant(pool, ctx.tenantId, async (tx) =>
      (await documentById(tx, ctx.tenantId, id)) ? withheldRows(tx, ctx.tenantId, id) : null,
    );
    if (rows === null) return reply.code(404).send(apiError('not_found', 'Unknown manual', 'id'));
    const pictures = await withTenant(pool, ctx.tenantId, (tx) =>
      pagesWithPicture(tx, ctx.tenantId, rows),
    );
    return reply.send({
      rows: rows.map((r) => ({
        id: r.id,
        documentId: r.documentId,
        title: r.title,
        page: r.page,
        kind: r.kind,
        code: r.code,
        section: r.section,
        text: r.body,
        picture: pictures.has(`${r.documentId}:${r.page}`),
      })),
    });
  });
  app.put(
    '/api/v1/manual-rows/:id',
    contract({ body: manualRowBodySchema }),
    async (request, reply) => {
      const ctx = await who(pool, request, reply, 'manage');
      if (!ctx) return;
      const { id } = request.params as { id: string };
      if (!idOrNotFound(reply, id, 'row')) return;
      const body = manualRowBodySchema.safeParse(request.body);
      if (!body.success) return problemReply(reply, body.error);
      const ok = await withTenant(pool, ctx.tenantId, async (tx) => {
        const documentId = await setWithheld(tx, ctx.tenantId, id, body.data.withheld);
        // A released row is searchable by meaning once it has a vector: queued in the same transaction.
        if (documentId && !body.data.withheld && config.jobBoss)
          await config.jobBoss.send(
            EMBED_QUEUE,
            { tenantId: ctx.tenantId, documentId },
            { ...BATCH_JOB, db: jobDb(tx as PoolClient) },
          );
        return documentId !== null;
      });
      if (!ok) return reply.code(404).send(apiError('not_found', 'Unknown row', 'id'));
      return reply.code(204).send();
    },
  );
}

/** The library's routes (ADR 0166). Search works without a reader (codes and words); meaning search needs one. */
export function registerLibraryRoutes(
  app: FastifyInstance,
  config: AppConfig,
  reader: Reader | null,
): void {
  registerSearch(app, config.pool, reader);
  registerPages(app, config.pool);
  registerCheck(app, config);
  registerWithheld(app, config);
  registerCardRoutes(app, config.pool);
  registerReadAgain(app, config, reader);
}
