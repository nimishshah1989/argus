import type { Pool } from 'pg';
import type { PgBoss } from 'pg-boss';
import { extractText, getDocumentProxy } from 'unpdf';
import { logFailures, withTenant, type JobRole } from '../../../kernel/index.js';
import { manualContent } from '../../files/index.js';
import { documentById, storeReading } from '../repo/manuals.js';
import { passagesOf } from './passages.js';

/** Reads one uploaded manual into passages (ADR 0165). The PDF never leaves the server. */
export const DOCUMENT_INGEST_QUEUE = 'document.ingest';

export interface IngestPayload {
  tenantId: string;
  documentId: string;
}

const QUEUE = { policy: 'standard', retryLimit: 1, retryDelay: 60, expireInSeconds: 900 } as const;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const NOT_PDF = 'This file is not a PDF. Save the manual as a PDF and upload it again.';
const UNREADABLE = 'This PDF could not be opened. Save it again as a PDF and upload it.';
const ALL_SCANS =
  'Every page of this PDF is a picture (a scan), so no text could be read yet. Reading scans comes in a later step.';

export type Reading =
  | {
      status: 'ready';
      pages: number;
      textPages: number;
      passages: ReturnType<typeof passagesOf>['passages'];
    }
  | { status: 'failed'; problem: string; pages: number };

/** The text of every page, then the passages; or why the file cannot be read. */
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
  const { passages, textPages } = passagesOf(pages);
  if (passages.length === 0) return { status: 'failed', problem: ALL_SCANS, pages: pages.length };
  return { status: 'ready', pages: pages.length, textPages, passages };
}

/** One job: a manual that is gone or already read is left alone, so a repeat does nothing. */
export async function runIngest(pool: Pool, raw: unknown): Promise<'ready' | 'failed' | 'skipped'> {
  const payload = raw as Partial<IngestPayload>;
  if (!UUID.test(payload.tenantId ?? '') || !UUID.test(payload.documentId ?? '')) return 'skipped';
  const { tenantId, documentId } = payload as IngestPayload;
  const bytes = await withTenant(pool, tenantId, async (tx) => {
    const doc = await documentById(tx, tenantId, documentId);
    if (!doc || doc.status !== 'reading') return null;
    return manualContent(tx, tenantId, doc.fileId);
  });
  if (!bytes) return 'skipped';
  const reading = await readManual(bytes);
  await withTenant(pool, tenantId, (tx) =>
    storeReading(
      tx,
      tenantId,
      documentId,
      reading.status === 'ready'
        ? {
            status: 'ready',
            problem: null,
            pages: reading.pages,
            textPages: reading.textPages,
            chunks: reading.passages,
          }
        : {
            status: 'failed',
            problem: reading.problem,
            pages: reading.pages,
            textPages: 0,
            chunks: [],
          },
    ),
  );
  console.log(
    JSON.stringify({ job: DOCUMENT_INGEST_QUEUE, tenantId, documentId, status: reading.status }),
  );
  return reading.status;
}

const queueReady = new WeakSet<PgBoss>();

export async function ensureIngestQueue(boss: PgBoss): Promise<void> {
  if (queueReady.has(boss)) return;
  if (!(await boss.getQueue(DOCUMENT_INGEST_QUEUE)))
    await boss.createQueue(DOCUMENT_INGEST_QUEUE, QUEUE);
  queueReady.add(boss);
}

/** Creates the queue for every role and, unless the role is `api`, the worker. */
export async function startManualJobs(
  boss: PgBoss,
  deps: { pool: Pool },
  role: JobRole,
): Promise<void> {
  await ensureIngestQueue(boss);
  if (role === 'api') return;
  await boss.work(
    DOCUMENT_INGEST_QUEUE,
    { batchSize: 1, pollingIntervalSeconds: 5 },
    logFailures(DOCUMENT_INGEST_QUEUE, async ([job]) => {
      if (job) await runIngest(deps.pool, job.data);
    }),
  );
}
