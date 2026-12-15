import type { PoolClient } from 'pg';
import type { ManualStatus } from '@uptimo/shared';

type Db = Pick<PoolClient, 'query'>;

/** SQL for the manual tables (ADR 0165, migration 0085). Every query names its tenant as well as row security. */

export interface DocumentRow {
  id: string;
  title: string;
  make: string | null;
  model: string | null;
  machineId: string | null;
  fileId: string;
  status: ManualStatus;
  problem: string | null;
  pages: number;
  textPages: number;
  replacedAt: Date | null;
  createdAt: Date;
}

const COLUMNS = `id, title, make, model, machine_id, file_id, status, problem, pages, text_pages, replaced_at,
  created_at`;

const toDocument = (r: Record<string, unknown>): DocumentRow => ({
  id: r.id as string,
  title: r.title as string,
  make: (r.make as string | null) ?? null,
  model: (r.model as string | null) ?? null,
  machineId: (r.machine_id as string | null) ?? null,
  fileId: r.file_id as string,
  status: r.status as ManualStatus,
  problem: (r.problem as string | null) ?? null,
  pages: Number(r.pages),
  textPages: Number(r.text_pages),
  replacedAt: (r.replaced_at as Date | null) ?? null,
  createdAt: r.created_at as Date,
});

export interface NewDocument {
  tenantId: string;
  fileId: string;
  title: string;
  make: string | null;
  model: string | null;
  machineId: string | null;
  loginId: string;
}

/** A new manual, waiting to be read. The older manual for the same machines is replaced only once this one is ready. */
export async function insertDocument(tx: Db, row: NewDocument): Promise<string> {
  const result = await tx.query(
    `INSERT INTO document (tenant_id, file_id, title, make, model, machine_id, uploaded_by_login_id)
     VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING id`,
    [row.tenantId, row.fileId, row.title, row.make, row.model, row.machineId, row.loginId],
  );
  return result.rows[0].id as string;
}

export async function documentById(
  tx: Db,
  tenantId: string,
  id: string,
): Promise<DocumentRow | null> {
  const row = (
    await tx.query(`SELECT ${COLUMNS} FROM document WHERE tenant_id = $1 AND id = $2`, [
      tenantId,
      id,
    ])
  ).rows[0];
  return row ? toDocument(row) : null;
}

/** Every manual of the plant, newest first, replaced ones included (they are shown as replaced). */
export async function allDocuments(tx: Db, tenantId: string): Promise<DocumentRow[]> {
  const rows = (
    await tx.query(
      `SELECT ${COLUMNS} FROM document WHERE tenant_id = $1 ORDER BY created_at DESC LIMIT 500`,
      [tenantId],
    )
  ).rows;
  return rows.map(toDocument);
}

export interface MachineKey {
  machineId: string;
  make: string | null;
  model: string | null;
}

/** The manuals in force for one machine: its own, and its make and model's; not replaced; any status. */
export async function documentsForMachine(
  tx: Db,
  tenantId: string,
  key: MachineKey,
): Promise<DocumentRow[]> {
  const rows = (
    await tx.query(
      `SELECT ${COLUMNS} FROM document
        WHERE tenant_id = $1 AND replaced_at IS NULL
          AND (machine_id = $2
               OR (machine_id IS NULL AND $3::text IS NOT NULL AND $4::text IS NOT NULL
                   AND lower(btrim(make)) = lower(btrim($3)) AND lower(btrim(model)) = lower(btrim($4))))
        ORDER BY created_at DESC`,
      [tenantId, key.machineId, key.make, key.model],
    )
  ).rows;
  return rows.map(toDocument);
}

export interface NewChunk {
  page: number;
  seq: number;
  section: string | null;
  body: string;
}

/**
 * The result of a reading: the passages replace any earlier ones, the counts and status are set, and when the manual
 * is ready every older manual for the same machines is marked replaced.
 */
export interface Reading {
  status: 'ready' | 'failed';
  problem: string | null;
  pages: number;
  textPages: number;
  chunks: NewChunk[];
}

export async function storeReading(
  tx: Db,
  tenantId: string,
  id: string,
  reading: Reading,
): Promise<void> {
  const { chunks } = reading;
  await tx.query('DELETE FROM document_chunk WHERE tenant_id = $1 AND document_id = $2', [
    tenantId,
    id,
  ]);
  for (let start = 0; start < chunks.length; start += 200) {
    const part = chunks.slice(start, start + 200);
    await tx.query(
      `INSERT INTO document_chunk (tenant_id, document_id, page, seq, section, body)
       SELECT $1, $2, c.page, c.seq, c.section, c.body
         FROM jsonb_to_recordset($3::jsonb) AS c(page int, seq int, section text, body text)`,
      [tenantId, id, JSON.stringify(part)],
    );
  }
  const done = (
    await tx.query(
      `UPDATE document SET status = $3, problem = $4, pages = $5, text_pages = $6, updated_at = now()
        WHERE tenant_id = $1 AND id = $2
        RETURNING machine_id, make, model, created_at`,
      [tenantId, id, reading.status, reading.problem, reading.pages, reading.textPages],
    )
  ).rows[0];
  if (!done || reading.status !== 'ready') return;
  await tx.query(
    `UPDATE document SET replaced_at = now(), updated_at = now()
      WHERE tenant_id = $1 AND id <> $2 AND replaced_at IS NULL AND created_at <= $6
        AND (($3::uuid IS NOT NULL AND machine_id = $3)
             OR ($3::uuid IS NULL AND machine_id IS NULL
                 AND lower(btrim(make)) = lower(btrim($4)) AND lower(btrim(model)) = lower(btrim($5))))`,
    [tenantId, id, done.machine_id, done.make, done.model, done.created_at],
  );
}

export interface ChunkHit {
  id: string;
  documentId: string;
  title: string;
  page: number;
  section: string | null;
  body: string;
}

/**
 * The best passages for a set of search words, from the given ready manuals only: any word may match (OR), ranked by
 * cover density, the heading counting more. `words` are plain lowercase words; Postgres stems them.
 */
export async function searchChunks(
  tx: Db,
  tenantId: string,
  search: { documentIds: string[]; words: string[]; limit: number },
): Promise<ChunkHit[]> {
  const { documentIds, words, limit } = search;
  if (documentIds.length === 0 || words.length === 0) return [];
  const rows = (
    await tx.query(
      `WITH q AS (
         SELECT to_tsquery('english', string_agg(quote_literal(w), ' | ')) AS query
           FROM unnest($3::text[]) AS w
       )
       SELECT c.id, c.document_id, d.title, c.page, c.section, c.body
         FROM document_chunk c
         JOIN document d ON d.tenant_id = c.tenant_id AND d.id = c.document_id
         CROSS JOIN q
        WHERE c.tenant_id = $1 AND c.document_id = ANY($2::uuid[]) AND d.status = 'ready'
          AND q.query IS NOT NULL AND c.search @@ q.query
        ORDER BY ts_rank_cd(c.search, q.query) DESC, c.page, c.seq
        LIMIT $4`,
      [tenantId, documentIds, words, limit],
    )
  ).rows;
  return rows.map((r) => ({
    id: r.id as string,
    documentId: r.document_id as string,
    title: r.title as string,
    page: Number(r.page),
    section: (r.section as string | null) ?? null,
    body: r.body as string,
  }));
}

export interface QuestionRow {
  id: string;
  machineId: string;
  ticketId: string | null;
  question: string;
  helped: boolean | null;
  createdAt: Date;
}

const toQuestion = (r: Record<string, unknown>): QuestionRow => ({
  id: r.id as string,
  machineId: r.machine_id as string,
  ticketId: (r.ticket_id as string | null) ?? null,
  question: r.question as string,
  helped: (r.helped as boolean | null) ?? null,
  createdAt: r.created_at as Date,
});

export async function insertQuestion(
  tx: Db,
  row: {
    tenantId: string;
    machineId: string;
    ticketId: string | null;
    question: string;
    loginId: string;
  },
): Promise<QuestionRow> {
  const result = await tx.query(
    `INSERT INTO document_question (tenant_id, machine_id, ticket_id, question, asked_by_login_id)
     VALUES ($1, $2, $3, $4, $5)
     RETURNING id, machine_id, ticket_id, question, helped, created_at`,
    [row.tenantId, row.machineId, row.ticketId, row.question, row.loginId],
  );
  return toQuestion(result.rows[0]);
}

export async function questionById(
  tx: Db,
  tenantId: string,
  id: string,
): Promise<QuestionRow | null> {
  const row = (
    await tx.query(
      `SELECT id, machine_id, ticket_id, question, helped, created_at
         FROM document_question WHERE tenant_id = $1 AND id = $2`,
      [tenantId, id],
    )
  ).rows[0];
  return row ? toQuestion(row) : null;
}

/** The latest questions asked about one machine. */
export async function questionsForMachine(
  tx: Db,
  tenantId: string,
  machineId: string,
  limit: number,
): Promise<QuestionRow[]> {
  const rows = (
    await tx.query(
      `SELECT id, machine_id, ticket_id, question, helped, created_at
         FROM document_question WHERE tenant_id = $1 AND machine_id = $2
        ORDER BY created_at DESC LIMIT $3`,
      [tenantId, machineId, limit],
    )
  ).rows;
  return rows.map(toQuestion);
}

/** Only the asker records whether it helped; another login's question is left as it is. */
export async function setHelped(
  tx: Db,
  tenantId: string,
  answer: { id: string; loginId: string; helped: boolean },
): Promise<boolean> {
  const { id, loginId, helped } = answer;
  const result = await tx.query(
    `UPDATE document_question SET helped = $4, updated_at = now()
      WHERE tenant_id = $1 AND id = $2 AND asked_by_login_id = $3`,
    [tenantId, id, loginId, helped],
  );
  return (result.rowCount ?? 0) > 0;
}
