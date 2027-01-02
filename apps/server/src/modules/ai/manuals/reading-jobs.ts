import type { Pool } from 'pg';
import type { PgBoss } from 'pg-boss';
import { withTenant } from '../../../kernel/index.js';
import { manualContent } from '../../files/index.js';
import {
  chunksWithoutVector,
  replaceChunks,
  documentWords,
  pageTexts,
  readPageCount,
  setEmbedModel,
  setProgress,
  storePages,
  storePagesKeepingChecks,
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
/**
 * Retries wait 1 min, then twice as long each time, up to 1 h: a job stuck on the reader tries about 20 times over
 * a day instead of every 2 min, which kept Cosmos's server-errors alarm firing (2 Jan 2027).
 */
export const BATCH_JOB = {
  heartbeatSeconds: 60,
  retryLimit: 20,
  retryDelay: 60,
  retryBackoff: true,
  retryDelayMax: 3_600,
} as const;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/**
 * Passages per /embed call. On Cosmos the reader has one CPU and a 512-token passage takes it about 3 s, so 32 ran
 * past the wait and every try failed (2 Jan 2027); 8 ends well inside it.
 */
const EMBED_BATCH = 8;
const readPayloadOk = (raw: unknown): raw is ReadPayload => {
  const p = (raw ?? {}) as Partial<ReadPayload>;
  return (
    UUID.test(String(p.tenantId)) &&
    UUID.test(String(p.documentId)) &&
    Number.isInteger(p.first) &&
    p.first! >= 1 &&
    (p.size === undefined || (Number.isInteger(p.size) && p.size >= 1)) &&
    (p.again === undefined || typeof p.again === 'boolean')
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
  /** Pages asked for at once; smaller after the reader ran out of time (batch when absent). */
  size?: number;
  /** A ready manual read again (ADR 0473): it stays in use, and a person's checks and earlier readings are kept. */
  again?: boolean;
}

/** The PDF of a manual still being read, with its page count so far (0 before the first batch). */
async function pdfWaiting(
  deps: BatchDeps,
  p: ReadPayload,
): Promise<{ bytes: Buffer; pages: number } | null> {
  return withTenant(deps.pool, p.tenantId, async (tx) => {
    const doc = await documentById(tx, p.tenantId, p.documentId);
    const wanted = p.again
      ? doc?.status === 'ready' && doc.replacedAt === null
      : doc?.status === 'reading';
    if (!doc || !wanted) return null;
    const bytes = await manualContent(tx, p.tenantId, doc.fileId);
    return bytes ? { bytes, pages: doc.pages } : null;
  });
}

/**
 * A page the reader could not read in its time (1 Jan 2027: dense wiring pages). It is kept as a scan with no text
 * and confidence 0, waiting for a check, so the manual's list shows it as not read and a person can type it in.
 */
export const UNREAD_PAGE = { kind: 'scan', confidence: 0, body: '' } as const;

async function storeUnread(deps: BatchDeps, p: ReadPayload, pages: number): Promise<void> {
  await withTenant(deps.pool, p.tenantId, async (tx) => {
    await storePages(tx, p.tenantId, p.documentId, [
      {
        page: p.first,
        ...UNREAD_PAGE,
        rotation: 0,
        codes: [],
        unsure: [],
        status: 'check',
        image: null,
        imageType: null,
      },
    ]);
    await setProgress(tx, p.tenantId, p.documentId, { pages, pagesRead: p.first });
  });
  console.log(JSON.stringify({ job: READ_QUEUE, ...p, unread: p.first }));
}

/** Read again, a page the reader could not read in its time keeps its earlier reading (ADR 0473). */
async function keepEarlier(deps: BatchDeps, p: ReadPayload, pages: number): Promise<void> {
  await withTenant(deps.pool, p.tenantId, (tx) =>
    setProgress(tx, p.tenantId, p.documentId, { pages, pagesRead: p.first }),
  );
  console.log(JSON.stringify({ job: READ_QUEUE, ...p, kept: p.first }));
}

/** A reading again that cannot go on ends where it is; the manual keeps every earlier reading (ADR 0473). */
async function endAgain(deps: BatchDeps, p: ReadPayload, pages: number): Promise<'failed'> {
  await withTenant(deps.pool, p.tenantId, async (tx) => {
    const doc = await documentById(tx, p.tenantId, p.documentId);
    await setProgress(tx, p.tenantId, p.documentId, { pages, pagesRead: doc?.pages ?? pages });
  });
  console.log(JSON.stringify({ job: READ_QUEUE, ...p, ended: 'unreadable' }));
  return 'failed';
}

/**
 * The reader ran out of time: the same pages are asked for in halves, down to one page; a single page that still
 * takes too long is kept as not read and reading goes on one page at a time. Before the page count is known there
 * is nothing to go on with, so the job is tried again as before.
 */
async function slowPages(deps: BatchDeps, job: ReadPayload, pages: number, error: unknown) {
  const size = job.size ?? deps.batch;
  if (size > 1) {
    await deps.boss.send(READ_QUEUE, { ...job, size: Math.ceil(size / 2) }, BATCH_JOB);
    return 'next' as const;
  }
  if (pages === 0) throw error;
  if (job.again) await keepEarlier(deps, job, pages);
  else await storeUnread(deps, job, pages);
  if (job.first >= pages) return finish(deps, job, pages);
  await deps.boss.send(READ_QUEUE, { ...job, first: job.first + 1, size: 1 }, BATCH_JOB);
  return 'next' as const;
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
  // Read again (ADR 0473), a page a person checked keeps its text and check.
  const store = p.again ? storePagesKeepingChecks : storePages;
  await withTenant(deps.pool, p.tenantId, async (tx) => {
    await store(
      tx,
      p.tenantId,
      p.documentId,
      result.readings.map((r) => ({
        page: r.page,
        kind: r.kind,
        rotation: r.rotation,
        // Confidence 0 marks a page not read (UNREAD_PAGE); a page that was read never carries it.
        confidence: r.confidence === 0 ? 0.001 : r.confidence,
        body: r.markdown,
        ...pageCheck(r),
        image: r.image === null ? null : Buffer.from(r.image, 'base64'),
        imageType: r.image === null ? null : r.image_type,
      })),
    );
    await setProgress(tx, p.tenantId, p.documentId, { pages: result.pages, pagesRead: last });
  });
}

/**
 * After the last batch of a reading again (ADR 0473): the rows are cut again as saving the words cuts them, so hidden
 * rows stay hidden and checked repair cards keep their checks; the reading ends and vectors follow.
 */
async function finishAgain(deps: BatchDeps, p: ReadPayload, pages: number): Promise<'ready'> {
  await withTenant(deps.pool, p.tenantId, async (tx) => {
    const chunks = chunksOf(await pageTexts(tx, p.tenantId, p.documentId));
    if (chunks.length > 0) await replaceChunks(tx, p.tenantId, p.documentId, chunks);
    await setProgress(tx, p.tenantId, p.documentId, { pages, pagesRead: pages });
  });
  await deps.boss.send(EMBED_QUEUE, { tenantId: p.tenantId, documentId: p.documentId }, BATCH_JOB);
  return 'ready';
}

/** After the last batch: the passages are cut, the manual is ready (word search works at once), vectors follow. */
async function finish(deps: BatchDeps, p: ReadPayload, pages: number): Promise<'ready' | 'failed'> {
  if (p.again) return finishAgain(deps, p, pages);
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

/** What a batch the reader refused or could not finish becomes. */
async function readFailed(
  deps: BatchDeps,
  job: ReadPayload,
  pages: number,
  error: unknown,
): Promise<'next' | 'ready' | 'failed'> {
  if (error instanceof ReaderError && error.code === 'unreadable')
    return job.again ? endAgain(deps, job, pages) : fail(deps, job, 0);
  if (error instanceof ReaderError && error.code === 'slow')
    return slowPages(deps, job, pages, error);
  if (error instanceof ReaderError && error.code === 'busy') {
    // Another manual is being read: wait a minute without using up a retry.
    await deps.boss.send(READ_QUEUE, job, { ...BATCH_JOB, startAfter: 60 });
    return 'next';
  }
  throw error; // down: the job is tried again later
}

/** Reads pages first .. first + batch - 1, stores them with their check, and queues the next batch or finishes. */
export async function runReadBatch(
  deps: BatchDeps,
  raw: unknown,
): Promise<'next' | 'ready' | 'failed' | 'skipped'> {
  if (!readPayloadOk(raw)) return 'skipped';
  const job = raw;
  const waiting = await pdfWaiting(deps, job);
  if (!waiting) return 'skipped';
  const size = Math.min(job.size ?? deps.batch, deps.batch);
  let result: Awaited<ReturnType<Reader['read']>>;
  try {
    result = await deps.reader.read(waiting.bytes, job.first, job.first + size - 1);
  } catch (error) {
    return readFailed(deps, { ...job, size }, waiting.pages, error);
  }
  const last = Math.min(result.pages, job.first + size - 1);
  await storeBatch(deps, job, result, last);
  console.log(JSON.stringify({ job: READ_QUEUE, ...job, last, pages: result.pages }));
  if (last >= result.pages) return finish(deps, job, result.pages);
  // After a slow stretch the batch grows back, doubling with each batch read in time.
  const next = size * 2 >= deps.batch ? {} : { size: size * 2 };
  const { size: _dropped, ...rest } = job;
  await deps.boss.send(READ_QUEUE, { ...rest, ...next, first: last + 1 }, BATCH_JOB);
  return 'next';
}

/** Vectors for up to EMBED_BATCH rows still without one; queues itself again until none is left. */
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
