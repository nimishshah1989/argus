import type { Pool } from 'pg';
import type { PgBoss } from 'pg-boss';
import { withTenant } from '../../../kernel/index.js';
import { manualContent } from '../../files/index.js';
import {
  chunksWithoutVector,
  documentWords,
  pageTexts,
  readPageCount,
  setEmbedModel,
  setProgress,
  storePages,
  storeVectors,
} from '../repo/library.js';
import { documentById, storeReading } from '../repo/manuals.js';
import { chunksOf, pageCheck, textForVector } from './library.js';
import { ReaderError, vectorLiteral, type Reader } from './reader.js';

/** Jobs of the manual library (ADR 0166): one batch of pages read by the reader, then vectors for every row. */
export const READ_QUEUE = 'document.read';
export const EMBED_QUEUE = 'document.embed';

/**
 * Every read or embed job (ADR 0166): the worker beats every 30 s, so a job whose server restarted mid-batch is
 * retried a minute later instead of waiting out its expiry; a batch is idempotent, so many retries cost nothing.
 */
export const BATCH_JOB = { heartbeatSeconds: 60, retryLimit: 20, retryDelay: 60 } as const;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const EMBED_BATCH = 32;
const readPayloadOk = (raw: unknown): raw is ReadPayload => {
  const p = (raw ?? {}) as Partial<ReadPayload>;
  return (
    UUID.test(String(p.tenantId)) &&
    UUID.test(String(p.documentId)) &&
    Number.isInteger(p.first) &&
    p.first! >= 1
  );
};
const NOTHING_READ =
  'No page of this manual could be read. Check that it is a clear scan, the right way up, and upload it again.';

export interface BatchDeps {
  pool: Pool;
  reader: Reader;
  boss: PgBoss;
  batch: number;
}

interface ReadPayload {
  tenantId: string;
  documentId: string;
  first: number;
}

async function pdfWaiting(deps: BatchDeps, p: ReadPayload): Promise<Buffer | null> {
  return withTenant(deps.pool, p.tenantId, async (tx) => {
    const doc = await documentById(tx, p.tenantId, p.documentId);
    if (!doc || doc.status !== 'reading') return null;
    return manualContent(tx, p.tenantId, doc.fileId);
  });
}

async function fail(deps: BatchDeps, p: ReadPayload, pages: number): Promise<'failed'> {
  await withTenant(deps.pool, p.tenantId, (tx) =>
    storeReading(tx, p.tenantId, p.documentId, {
      status: 'failed',
      problem: NOTHING_READ,
      pages,
      textPages: 0,
      chunks: [],
    }),
  );
  return 'failed';
}

async function storeBatch(
  deps: BatchDeps,
  p: ReadPayload,
  result: Awaited<ReturnType<Reader['read']>>,
  last: number,
): Promise<void> {
  await withTenant(deps.pool, p.tenantId, async (tx) => {
    await storePages(
      tx,
      p.tenantId,
      p.documentId,
      result.readings.map((r) => ({
        page: r.page,
        kind: r.kind,
        rotation: r.rotation,
        confidence: r.confidence,
        body: r.markdown,
        ...pageCheck(r),
        image: r.image === null ? null : Buffer.from(r.image, 'base64'),
        imageType: r.image === null ? null : r.image_type,
      })),
    );
    await setProgress(tx, p.tenantId, p.documentId, { pages: result.pages, pagesRead: last });
  });
}

/** After the last batch: the passages are cut, the manual is ready (word search works at once), vectors follow. */
async function finish(deps: BatchDeps, p: ReadPayload, pages: number): Promise<'ready' | 'failed'> {
  const cut = await withTenant(deps.pool, p.tenantId, async (tx) => {
    const chunks = chunksOf(await pageTexts(tx, p.tenantId, p.documentId));
    if (chunks.length === 0) return false;
    const textPages = await readPageCount(tx, p.tenantId, p.documentId);
    await storeReading(tx, p.tenantId, p.documentId, {
      status: 'ready',
      problem: null,
      pages,
      textPages,
      chunks,
    });
    return true;
  });
  if (!cut) return fail(deps, p, pages);
  await deps.boss.send(EMBED_QUEUE, { tenantId: p.tenantId, documentId: p.documentId }, BATCH_JOB);
  return 'ready';
}

/** Reads pages first .. first + batch - 1, stores them with their check, and queues the next batch or finishes. */
export async function runReadBatch(
  deps: BatchDeps,
  raw: unknown,
): Promise<'next' | 'ready' | 'failed' | 'skipped'> {
  if (!readPayloadOk(raw)) return 'skipped';
  const job = raw;
  const bytes = await pdfWaiting(deps, job);
  if (!bytes) return 'skipped';
  let result: Awaited<ReturnType<Reader['read']>>;
  try {
    result = await deps.reader.read(bytes, job.first, job.first + deps.batch - 1);
  } catch (error) {
    if (error instanceof ReaderError && error.code === 'unreadable') return fail(deps, job, 0);
    if (error instanceof ReaderError && error.code === 'busy') {
      // Another manual is being read: wait a minute without using up a retry.
      await deps.boss.send(READ_QUEUE, job, { ...BATCH_JOB, startAfter: 60 });
      return 'next';
    }
    throw error; // down: the job is tried again later
  }
  const last = Math.min(result.pages, job.first + deps.batch - 1);
  await storeBatch(deps, job, result, last);
  console.log(JSON.stringify({ job: READ_QUEUE, ...job, last, pages: result.pages }));
  if (last >= result.pages) return finish(deps, job, result.pages);
  await deps.boss.send(READ_QUEUE, { ...job, first: last + 1 }, BATCH_JOB);
  return 'next';
}

/** Vectors for up to 32 rows still without one; queues itself again until none is left. */
export async function runEmbed(deps: BatchDeps, raw: unknown): Promise<number> {
  const p = (typeof raw === 'object' && raw !== null ? raw : {}) as Partial<{
    tenantId: string;
    documentId: string;
  }>;
  if (!UUID.test(p.tenantId ?? '') || !UUID.test(p.documentId ?? '')) return 0;
  const { tenantId, documentId } = p as { tenantId: string; documentId: string };
  const todo = await withTenant(deps.pool, tenantId, async (tx) => {
    const doc = await documentById(tx, tenantId, documentId);
    if (!doc || doc.status !== 'ready' || doc.replacedAt) return null;
    return {
      rows: await chunksWithoutVector(tx, tenantId, documentId, EMBED_BATCH),
      words: await documentWords(tx, tenantId, documentId),
    };
  });
  if (!todo || todo.rows.length === 0) return 0;
  const { model, vectors } = await deps.reader.embed(
    todo.rows.map((r) => textForVector(r, todo.words)),
  );
  await withTenant(deps.pool, tenantId, async (tx) => {
    await storeVectors(
      tx,
      tenantId,
      todo.rows.map((r, i) => ({ id: r.id, vector: vectorLiteral(vectors[i]!) })),
    );
    await setEmbedModel(tx, tenantId, documentId, model);
  });
  if (todo.rows.length === EMBED_BATCH)
    await deps.boss.send(EMBED_QUEUE, { tenantId, documentId }, BATCH_JOB);
  return todo.rows.length;
}
