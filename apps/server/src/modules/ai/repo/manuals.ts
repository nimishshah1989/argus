import type { PoolClient } from 'pg';
import type { ManualStatus } from '@uptimo/shared';
import { modelKey } from '@uptimo/shared/machine-specs';
import { cardOf } from '../manuals/cards.js';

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
  /** Migration 0086 (ADR 0166). */
  kind: string | null;
  modelKeys: string[];
  pagesRead: number;
  words: Record<string, string>;
  checkedAt: Date | null;
  pagesToCheck: number;
  withheld: number;
  codeRows: number;
  rows: number;
  rowsWithVector: number;
}

const COLUMNS = `id, title, make, model, machine_id, file_id, status, problem, pages, text_pages, replaced_at,
  created_at, kind, model_keys, pages_read, words, checked_at,
  (SELECT count(*) FROM document_page p
    WHERE p.tenant_id = document.tenant_id AND p.document_id = document.id AND p.status = 'check')::int AS pages_to_check,
  (SELECT count(*) FILTER (WHERE c.restricted) || ',' || count(*) FILTER (WHERE c.code IS NOT NULL) || ','
          || count(*) || ',' || count(c.embedding) FILTER (WHERE NOT c.restricted)
     FROM document_chunk c WHERE c.tenant_id = document.tenant_id AND c.document_id = document.id) AS chunk_counts`;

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
  ...extraOf(r),
});

function extraOf(r: Record<string, unknown>) {
  const [withheld, codeRows, rows, rowsWithVector] = String(r.chunk_counts ?? '0,0,0,0')
    .split(',')
    .map(Number);
  return {
    kind: (r.kind as string | null) ?? null,
    modelKeys: (r.model_keys as string[] | undefined) ?? [],
    pagesRead: Number(r.pages_read ?? 0),
    words: (r.words as Record<string, string> | undefined) ?? {},
    checkedAt: (r.checked_at as Date | null) ?? null,
    pagesToCheck: Number(r.pages_to_check ?? 0),
    withheld: withheld ?? 0,
    codeRows: codeRows ?? 0,
    rows: rows ?? 0,
    rowsWithVector: rowsWithVector ?? 0,
  };
}

export interface NewDocument {
  tenantId: string;
  fileId: string;
  title: string;
  make: string | null;
  model: string | null;
  machineId: string | null;
  loginId: string;
  modelKeys?: string[];
  kind?: string | null;
}

/** A new manual, waiting to be read. The older manual for the same machines is replaced only once this one is ready. */
export async function insertDocument(tx: Db, row: NewDocument): Promise<string> {
  const result = await tx.query(
    `INSERT INTO document (tenant_id, file_id, title, make, model, machine_id, uploaded_by_login_id, model_keys, kind)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9) RETURNING id`,
    [
      row.tenantId,
      row.fileId,
      row.title,
      row.make,
      row.model,
      row.machineId,
      row.loginId,
      row.modelKeys ?? [],
      row.kind ?? null,
    ],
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
                   AND lower(btrim(make)) = lower(btrim($3)) AND lower(btrim(model)) = lower(btrim($4)))
               OR ($5::text <> '' AND $5 = ANY(model_keys)))
        ORDER BY created_at DESC`,
      [tenantId, key.machineId, key.make, key.model, modelKey(key.model)],
    )
  ).rows;
  return rows.map(toDocument);
}

export interface NewChunk {
  page: number;
  seq: number;
  section: string | null;
  body: string;
  /** Migration 0086: an alarm or signal row under its code, and whether it is withheld. */
  kind?: 'passage' | 'alarm' | 'signal';
  code?: string | null;
  restricted?: boolean;
}

/** Each page's codes that only one reader saw (ADR 0166), by page number. */
export async function pageUnsure(
  tx: Db,
  tenantId: string,
  documentId: string,
): Promise<Map<number, string[]>> {
  const rows = (
    await tx.query(
      'SELECT page, unsure FROM document_page WHERE tenant_id = $1 AND document_id = $2',
      [tenantId, documentId],
    )
  ).rows;
  return new Map(rows.map((r) => [r.page as number, r.unsure as string[]]));
}

/** Each alarm row gets its repair card (ADR 0167), blocked while a code on its page is unsure (none on a text page). */
function withCard(c: NewChunk, unsure: readonly string[]) {
  const k = cardOf(
    {
      kind: c.kind ?? 'passage',
      code: c.code ?? null,
      body: c.body,
      page: c.page,
      restricted: c.restricted ?? false,
    },
    unsure,
  );
  return { ...c, card: k.card, card_status: k.status, card_blocked: k.blocked };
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
  const unsure = await pageUnsure(tx, tenantId, id);
  await tx.query('DELETE FROM document_chunk WHERE tenant_id = $1 AND document_id = $2', [
    tenantId,
    id,
  ]);
  for (let start = 0; start < chunks.length; start += 200) {
    const part = chunks.slice(start, start + 200).map((c) => withCard(c, unsure.get(c.page) ?? []));
    await tx.query(
      `INSERT INTO document_chunk (tenant_id, document_id, page, seq, section, body, kind, code, restricted,
                                   card, card_status, card_blocked)
       SELECT $1, $2, c.page, c.seq, c.section, c.body, coalesce(c.kind, 'passage'), c.code, coalesce(c.restricted, false),
              NULLIF(c.card, 'null'::jsonb), c.card_status, c.card_blocked
         FROM jsonb_to_recordset($3::jsonb)
           AS c(page int, seq int, section text, body text, kind text, code text, restricted boolean, card jsonb,
                card_status text, card_blocked text[])`,
      [tenantId, id, JSON.stringify(part)],
    );
  }
  const done = (
    await tx.query(
      `UPDATE document SET status = $3, problem = $4, pages = $5, text_pages = $6, updated_at = now()
        WHERE tenant_id = $1 AND id = $2
        RETURNING machine_id, make, model, created_at, kind, model_keys`,
      [tenantId, id, reading.status, reading.problem, reading.pages, reading.textPages],
    )
  ).rows[0];
  if (!done || reading.status !== 'ready') return;
  // Only a manual of the same kind is replaced (ADR 0166): a model keeps its troubleshooting and electrical manuals
  // side by side. Manuals from before 0086 have no kind, so they replace each other as before.
  await tx.query(
    `UPDATE document SET replaced_at = now(), updated_at = now()
      WHERE tenant_id = $1 AND id <> $2 AND replaced_at IS NULL AND created_at <= $6
        AND kind IS NOT DISTINCT FROM $7
        AND (($3::uuid IS NOT NULL AND machine_id = $3)
             OR (cardinality($8::text[]) > 0 AND model_keys && $8::text[])
             OR ($3::uuid IS NULL AND machine_id IS NULL AND cardinality($8::text[]) = 0
                 AND lower(btrim(make)) = lower(btrim($4)) AND lower(btrim(model)) = lower(btrim($5))))`,
    [
      tenantId,
      id,
      done.machine_id,
      done.make,
      done.model,
      done.created_at,
      done.kind,
      done.model_keys,
    ],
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
