import type { FastifyInstance } from 'fastify';
import type { Pool, PoolClient } from 'pg';
import type { PgBoss } from 'pg-boss';
import { canManageManuals } from '@uptimo/domain';
import { apiError } from '@uptimo/shared';
import { NO_BODY, idOrNotFound, jobDb, withTenant, type AppConfig } from '../../../kernel/index.js';
import { requireAuth } from '../../identity/index.js';
import { actorOf, forbidden } from '../../plant/index.js';
import { setProgress } from '../repo/library.js';
import { documentById, lockDocument } from '../repo/manuals.js';
import { ensureIngestQueue } from './ingest.js';
import { isReadingAgain, manualOf } from './manual-view.js';
import type { Reader } from './reader.js';
import { BATCH_JOB, READ_QUEUE } from './reading-jobs.js';

/**
 * Reading a manual again (ADR 0473): its stored pages go through the reader once more, so a better second reader can
 * clear codes it was unsure of. The manual stays ready and in use; the job carries `again`, which keeps a person's
 * checked pages, the plant's words, hidden rows and checked repair cards (reading-jobs.ts).
 */
export type ReadAgainOutcome = 'started' | 'not_found' | 'not_ready' | 'not_read' | 'busy';

export async function startReadAgain(
  deps: { pool: Pool; boss: PgBoss },
  ids: { tenantId: string; documentId: string },
): Promise<ReadAgainOutcome> {
  await ensureIngestQueue(deps.boss);
  return withTenant(deps.pool, ids.tenantId, async (tx) => {
    await lockDocument(tx, ids.tenantId, ids.documentId);
    const doc = await documentById(tx, ids.tenantId, ids.documentId);
    if (!doc) return 'not_found';
    if (doc.status !== 'ready' || doc.replacedAt !== null) return 'not_ready';
    if (doc.readPages === 0) return 'not_read';
    if (isReadingAgain(doc)) return 'busy';
    await setProgress(tx, ids.tenantId, ids.documentId, { pages: doc.pages, pagesRead: 0 });
    // Sent in the same transaction: the job exists only if the progress was reset.
    await deps.boss.send(
      READ_QUEUE,
      { ...ids, first: 1, again: true },
      {
        ...BATCH_JOB,
        db: jobDb(tx as PoolClient),
      },
    );
    return 'started';
  });
}

const REFUSED: Record<Exclude<ReadAgainOutcome, 'started' | 'not_found'>, string> = {
  not_ready: 'Only a manual that has been read, and is not replaced, can be read again.',
  not_read: 'This manual has text pages only; there are no scanned pages to read again.',
  busy: 'This manual is being read again already.',
};

/** `POST /api/v1/manuals/:id/read-again`, for the maintenance head and admin. */
export function registerReadAgain(
  app: FastifyInstance,
  config: AppConfig,
  reader: Reader | null,
): void {
  const { pool } = config;
  app.post('/api/v1/manuals/:id/read-again', NO_BODY, async (request, reply) => {
    const ctx = await requireAuth(pool, request, reply);
    if (!ctx) return;
    if (!canManageManuals(actorOf(ctx))) return forbidden(reply);
    const { id } = request.params as { id: string };
    if (!idOrNotFound(reply, id, 'manual')) return;
    const exists = await withTenant(pool, ctx.tenantId, (tx) => documentById(tx, ctx.tenantId, id));
    if (!exists) return reply.code(404).send(apiError('not_found', 'Unknown manual', 'id'));
    if (!reader || !config.jobBoss)
      return reply
        .code(409)
        .send(apiError('conflict', 'Reading manuals is switched off on this server.', 'id'));
    const outcome = await startReadAgain(
      { pool, boss: config.jobBoss },
      { tenantId: ctx.tenantId, documentId: id },
    );
    if (outcome === 'not_found')
      return reply.code(404).send(apiError('not_found', 'Unknown manual', 'id'));
    if (outcome !== 'started')
      return reply.code(409).send(apiError('conflict', REFUSED[outcome], 'id'));
    const doc = await withTenant(pool, ctx.tenantId, (tx) => documentById(tx, ctx.tenantId, id));
    return reply.send(manualOf(doc!));
  });
}
