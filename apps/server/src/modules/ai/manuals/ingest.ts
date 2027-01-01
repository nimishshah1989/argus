import type { Pool } from 'pg';
import type { PgBoss } from 'pg-boss';
import { extractText, getDocumentProxy } from 'unpdf';
import { logFailures, withTenant, type JobRole } from '../../../kernel/index.js';
import { manualContent } from '../../files/index.js';
import { setProgress } from '../repo/library.js';
import { documentById, storeReading } from '../repo/manuals.js';
import { chunksOf } from './library.js';
import { READ_BATCH, type Reader } from './reader.js';
import { resumeStalled } from './resume.js';
import {
  BATCH_JOB,
  EMBED_QUEUE,
  READ_QUEUE,
  runEmbed,
  runReadBatch,
  type BatchDeps,
} from './reading-jobs.js';

/**
 * Reads one uploaded manual (ADR 0165, ADR 0166). The PDF never leaves our servers. A manual whose every page has a
 * text layer is read here at once. One with scanned pages goes to the reader service, six pages a job, each job
 * queueing the next, so a 300-page scan is read in the background and shows its progress. Vectors follow.
 */
export const DOCUMENT_INGEST_QUEUE = 'document.ingest';

export interface IngestPayload {
  tenantId: string;
  documentId: string;
}

const QUEUE = { policy: 'standard', retryLimit: 1, retryDelay: 60, expireInSeconds: 900 } as const;
const BATCH_QUEUE = {
  policy: 'standard',
  retryLimit: 20,
  retryDelay: 60,
  heartbeatSeconds: 60,
  expireInSeconds: 1800,
} as const;
const idsOk = (raw: unknown): raw is IngestPayload => {
  const p = (raw ?? {}) as Partial<IngestPayload>;
  return UUID.test(String(p.tenantId)) && UUID.test(String(p.documentId));
};
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const NOT_PDF = 'This file is not a PDF. Save the manual as a PDF and upload it again.';
const UNREADABLE = 'This PDF could not be opened. Save it again as a PDF and upload it.';
const ALL_SCANS =
  'Every page of this PDF is a picture (a scan), and the page reader is not switched on for this server.';

export type Reading =
  | {
      status: 'ready';
      pages: number;
      textPages: number;
      texts: string[];
    }
  | { status: 'scans'; pages: number; textPages: number }
  | { status: 'failed'; problem: string; pages: number };

const readable = (text: string): number => (text.match(/[\p{L}\p{N}]/gu) ?? []).length;

/** The text of every page when every page has text; else whether it has scans; or why the file cannot be read. */
export async function readManual(bytes: Buffer): Promise<Reading> {
  if (bytes.subarray(0, 5).toString('latin1') !== '%PDF-')
    return { status: 'failed', problem: NOT_PDF, pages: 0 };
  let pages: string[];
  try {
    const pdf = await getDocumentProxy(new Uint8Array(bytes));
    pages = (await extractText(pdf, { mergePages: false })).text;
  } catch {
    return { status: 'failed', problem: UNREADABLE, pages: 0 };
  }
  // A PDF with no pages, or no words and no scans on any page, can never answer a question.
  if (pages.length === 0) return { status: 'failed', problem: UNREADABLE, pages: 0 };
  const textPages = pages.filter((p) => readable(p) >= 40).length;
  // A page with almost nothing on it (a cover, a blank) is not a scan waiting to be read.
  const scans = pages.filter((p) => readable(p) < 40).length;
  if (scans > 0 && scans >= Math.max(1, Math.ceil(pages.length * 0.1)))
    return { status: 'scans', pages: pages.length, textPages };
  return { status: 'ready', pages: pages.length, textPages, texts: pages };
}

export interface IngestDeps {
  reader?: Reader | null;
  boss?: PgBoss | null;
}

/** The manual's PDF while it waits to be read; null when it is gone or already read. */
async function waiting(pool: Pool, tenantId: string, documentId: string): Promise<Buffer | null> {
  return withTenant(pool, tenantId, async (tx) => {
    const doc = await documentById(tx, tenantId, documentId);
    if (!doc || doc.status !== 'reading') return null;
    return manualContent(tx, tenantId, doc.fileId);
  });
}

async function storeText(pool: Pool, ids: IngestPayload, reading: Reading): Promise<void> {
  const { tenantId, documentId } = ids;
  const stored =
    reading.status === 'ready'
      ? {
          status: 'ready' as const,
          problem: null,
          pages: reading.pages,
          textPages: reading.textPages,
          chunks: chunksOf(reading.texts.map((body, i) => ({ page: i + 1, body }))),
        }
      : {
          status: 'failed' as const,
          problem: reading.status === 'failed' ? reading.problem : ALL_SCANS,
          pages: reading.pages,
          textPages: 0,
          chunks: [],
        };
  await withTenant(pool, tenantId, (tx) => storeReading(tx, tenantId, documentId, stored));
}

/** One job: a manual that is gone or already read is left alone, so a repeat does nothing. */
export async function runIngest(
  pool: Pool,
  raw: unknown,
  deps: IngestDeps = {},
): Promise<'ready' | 'failed' | 'skipped' | 'reading'> {
  if (!idsOk(raw)) return 'skipped';
  const ids = raw;
  const bytes = await waiting(pool, ids.tenantId, ids.documentId);
  if (!bytes) return 'skipped';
  const reading = await readManual(bytes);
  const boss = deps.reader ? (deps.boss ?? null) : null;
  let status: 'ready' | 'failed' | 'reading' = reading.status === 'ready' ? 'ready' : 'failed';
  if (reading.status === 'scans' && boss) {
    // The page count is known before the first batch, so even a first page too slow to read can be kept as not read.
    await withTenant(pool, ids.tenantId, (tx) =>
      setProgress(tx, ids.tenantId, ids.documentId, { pages: reading.pages, pagesRead: 0 }),
    );
    await ensureReadingQueues(boss);
    await boss.send(READ_QUEUE, { ...ids, first: 1 }, BATCH_JOB);
    status = 'reading';
  } else {
    await storeText(pool, ids, reading);
    if (status === 'ready' && boss) {
      await ensureReadingQueues(boss);
      await boss.send(EMBED_QUEUE, ids, BATCH_JOB);
    }
  }
  console.log(JSON.stringify({ job: DOCUMENT_INGEST_QUEUE, ...ids, status }));
  return status;
}

const queueReady = new WeakSet<PgBoss>();

export async function ensureIngestQueue(boss: PgBoss): Promise<void> {
  if (queueReady.has(boss)) return;
  if (!(await boss.getQueue(DOCUMENT_INGEST_QUEUE)))
    await boss.createQueue(DOCUMENT_INGEST_QUEUE, QUEUE);
  await ensureReadingQueues(boss);
  queueReady.add(boss);
}

async function ensureReadingQueues(boss: PgBoss): Promise<void> {
  for (const name of [READ_QUEUE, EMBED_QUEUE])
    if (!(await boss.getQueue(name))) await boss.createQueue(name, BATCH_QUEUE);
    else await boss.updateQueue(name, { retryLimit: 20, retryDelay: 60 });
}

/** Creates the queues for every role and, unless the role is `api`, the workers. */
export async function startManualJobs(
  boss: PgBoss,
  deps: { pool: Pool; reader?: Reader | null },
  role: JobRole,
): Promise<void> {
  await ensureIngestQueue(boss);
  if (role === 'api') return;
  const reader = deps.reader ?? null;
  await boss.work(
    DOCUMENT_INGEST_QUEUE,
    { batchSize: 1, pollingIntervalSeconds: 5 },
    logFailures(DOCUMENT_INGEST_QUEUE, async ([job]) => {
      if (job) await runIngest(deps.pool, job.data, { reader, boss });
    }),
  );
  if (!reader) return;
  const batch: BatchDeps = { pool: deps.pool, reader, boss, batch: READ_BATCH };
  await boss.work(
    READ_QUEUE,
    { batchSize: 1, pollingIntervalSeconds: 5 },
    logFailures(READ_QUEUE, async ([job]) => {
      if (job) await runReadBatch(batch, job.data);
    }),
  );
  await boss.work(
    EMBED_QUEUE,
    { batchSize: 1, pollingIntervalSeconds: 5 },
    logFailures(EMBED_QUEUE, async ([job]) => {
      if (job) await runEmbed(batch, job.data);
    }),
  );
  await resumeStalled(boss);
}
