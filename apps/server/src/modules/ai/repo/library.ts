import type { PoolClient } from 'pg';
import type { AlarmCard } from '@uptimo/domain/repair-cards';
import { cardOf, type CheckedBefore } from '../manuals/cards.js';
import { keepWithheld, type LibraryChunk } from '../manuals/library.js';
import { pageUnsure } from './cards.js';

type Db = Pick<PoolClient, 'query'>;

/** SQL for the manual library (ADR 0166, migration 0086). Every query names its tenant as well as row security. */

export interface StoredPage {
  page: number;
  kind: 'text' | 'scan' | 'drawing' | 'blank';
  rotation: number;
  confidence: number | null;
  body: string;
  codes: string[];
  unsure: string[];
  status: 'ok' | 'check';
  image: Buffer | null;
  imageType: string | null;
}

/** Pages as read; a page read again replaces its earlier reading and clears its check. */
export async function storePages(
  tx: Db,
  tenantId: string,
  documentId: string,
  pages: StoredPage[],
): Promise<void> {
  await writePages(tx, { tenantId, documentId, keepChecked: false }, pages);
}

/**
 * Pages of a manual read again (ADR 0473): as storePages, except that a page a person checked keeps its text and
 * check, and the new reading of it is dropped.
 */
export async function storePagesKeepingChecks(
  tx: Db,
  tenantId: string,
  documentId: string,
  pages: StoredPage[],
): Promise<void> {
  await writePages(tx, { tenantId, documentId, keepChecked: true }, pages);
}

async function writePages(
  tx: Db,
  to: { tenantId: string; documentId: string; keepChecked: boolean },
  pages: StoredPage[],
): Promise<void> {
  const keep = to.keepChecked ? ` WHERE document_page.status <> 'checked'` : '';
  for (const pg of pages) {
    await tx.query(
      `INSERT INTO document_page
         (tenant_id, document_id, page, kind, rotation, confidence, body, codes, unsure, status, image, image_type)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)
       ON CONFLICT (tenant_id, document_id, page) DO UPDATE SET
         kind = EXCLUDED.kind, rotation = EXCLUDED.rotation, confidence = EXCLUDED.confidence, body = EXCLUDED.body,
         codes = EXCLUDED.codes, unsure = EXCLUDED.unsure, status = EXCLUDED.status, image = EXCLUDED.image,
         image_type = EXCLUDED.image_type, checked_by_login_id = NULL, checked_at = NULL, updated_at = now()${keep}`,
      [
        to.tenantId,
        to.documentId,
        pg.page,
        pg.kind,
        pg.rotation,
        pg.confidence,
        pg.body,
        pg.codes,
        pg.unsure,
        pg.status,
        pg.image,
        pg.imageType,
      ],
    );
  }
}

export async function setProgress(
  tx: Db,
  tenantId: string,
  documentId: string,
  progress: { pages: number; pagesRead: number },
): Promise<void> {
  await tx.query(
    `UPDATE document SET pages = $3, pages_read = $4, updated_at = now() WHERE tenant_id = $1 AND id = $2`,
    [tenantId, documentId, progress.pages, progress.pagesRead],
  );
}

/** Pages with text after a reading again (ADR 0473). */
export async function setTextPages(
  tx: Db,
  tenantId: string,
  documentId: string,
  textPages: number,
): Promise<void> {
  await tx.query(
    `UPDATE document SET text_pages = $3, updated_at = now() WHERE tenant_id = $1 AND id = $2`,
    [tenantId, documentId, textPages],
  );
}

export async function pageTexts(
  tx: Db,
  tenantId: string,
  documentId: string,
): Promise<{ page: number; body: string }[]> {
  const rows = (
    await tx.query(
      `SELECT page, body FROM document_page WHERE tenant_id = $1 AND document_id = $2 ORDER BY page`,
      [tenantId, documentId],
    )
  ).rows;
  return rows.map((r) => ({ page: Number(r.page), body: r.body as string }));
}

/** Pages with readable text, for the manual's count. */
export async function readPageCount(tx: Db, tenantId: string, documentId: string): Promise<number> {
  const row = (
    await tx.query(
      `SELECT count(*)::int AS n FROM document_page
        WHERE tenant_id = $1 AND document_id = $2 AND kind IN ('text', 'scan') AND body <> ''`,
      [tenantId, documentId],
    )
  ).rows[0];
  return Number(row?.n ?? 0);
}

/** Each row with its repair card (cardOf), from its page's unsure codes and the cards a person checked before. */
async function withCards(tx: Db, tenantId: string, documentId: string, chunks: LibraryChunk[]) {
  const unsure = await pageUnsure(tx, tenantId, documentId);
  const checked: CheckedBefore[] = (
    await tx.query(
      `SELECT code, card, card_machine_ids, card_checked_by_login_id, card_checked_at
         FROM document_chunk
        WHERE tenant_id = $1 AND document_id = $2 AND card_status = 'checked' AND code IS NOT NULL`,
      [tenantId, documentId],
    )
  ).rows.map((r) => ({
    code: r.code as string,
    card: r.card as AlarmCard,
    machineIds: r.card_machine_ids as string[],
    checkedBy: (r.card_checked_by_login_id as string | null) ?? null,
    checkedAt: r.card_checked_at ? new Date(r.card_checked_at as string).toISOString() : null,
  }));
  const rows = chunks.map((c) => {
    const k = cardOf(c, unsure.get(c.page) ?? [], checked);
    return {
      ...c,
      card: k.card,
      card_status: k.status,
      card_blocked: k.blocked,
      card_machine_ids: k.machineIds,
      card_checked_by_login_id: k.checkedBy,
      card_checked_at: k.checkedAt,
    };
  });
  return rows;
}

/**
 * A manual's searched rows, replacing any earlier ones; their vectors are filled in afterwards. Rows withheld before
 * (by the rule or by a person) stay withheld (keepWithheld). Each alarm row gets its repair card (ADR 0167), blocked
 * while a code on its page is unsure; a card a person checked keeps its checks when its words did not change.
 */
export async function replaceChunks(
  tx: Db,
  tenantId: string,
  documentId: string,
  cut: LibraryChunk[],
): Promise<void> {
  const before = (
    await tx.query(
      `SELECT page, code, body FROM document_chunk
        WHERE tenant_id = $1 AND document_id = $2 AND restricted`,
      [tenantId, documentId],
    )
  ).rows as { page: number; code: string | null; body: string }[];
  const chunks = keepWithheld(before, cut);
  const rows = await withCards(tx, tenantId, documentId, chunks);
  await tx.query('DELETE FROM document_chunk WHERE tenant_id = $1 AND document_id = $2', [
    tenantId,
    documentId,
  ]);
  for (let start = 0; start < rows.length; start += 200) {
    await tx.query(
      `INSERT INTO document_chunk (tenant_id, document_id, page, seq, kind, code, section, body, restricted,
                                   card, card_status, card_blocked, card_machine_ids, card_checked_by_login_id,
                                   card_checked_at)
       SELECT $1, $2, c.page, c.seq, c.kind, c.code, c.section, c.body, c.restricted,
              NULLIF(c.card, 'null'::jsonb), c.card_status, c.card_blocked, c.card_machine_ids, c.card_checked_by_login_id, c.card_checked_at
         FROM jsonb_to_recordset($3::jsonb)
           AS c(page int, seq int, kind text, code text, section text, body text, restricted boolean, card jsonb,
                card_status text, card_blocked text[], card_machine_ids uuid[], card_checked_by_login_id uuid,
                card_checked_at timestamptz)`,
      [tenantId, documentId, JSON.stringify(rows.slice(start, start + 200))],
    );
  }
}

export interface ChunkToEmbed {
  id: string;
  section: string | null;
  body: string;
}

/** Rows still without a vector, first ones first. */
export async function chunksWithoutVector(
  tx: Db,
  tenantId: string,
  documentId: string,
  limit: number,
): Promise<ChunkToEmbed[]> {
  const rows = (
    await tx.query(
      `SELECT id, section, body FROM document_chunk
        WHERE tenant_id = $1 AND document_id = $2 AND embedding IS NULL AND NOT restricted
        ORDER BY seq LIMIT $3`,
      [tenantId, documentId, limit],
    )
  ).rows;
  return rows.map((r) => ({
    id: r.id as string,
    section: (r.section as string | null) ?? null,
    body: r.body as string,
  }));
}

export async function storeVectors(
  tx: Db,
  tenantId: string,
  rows: { id: string; vector: string }[],
): Promise<void> {
  if (rows.length === 0) return;
  await tx.query(
    `UPDATE document_chunk c SET embedding = v.vector::vector, updated_at = now()
       FROM jsonb_to_recordset($2::jsonb) AS v(id uuid, vector text)
      WHERE c.tenant_id = $1 AND c.id = v.id`,
    [tenantId, JSON.stringify(rows)],
  );
}

/** Clears every vector of a manual, so the next embedding pass redoes them (new word pairs, a new model). */
export async function clearVectors(tx: Db, tenantId: string, documentId: string): Promise<void> {
  await tx.query(
    `UPDATE document_chunk SET embedding = NULL, updated_at = now() WHERE tenant_id = $1 AND document_id = $2`,
    [tenantId, documentId],
  );
}

export async function setEmbedModel(
  tx: Db,
  tenantId: string,
  documentId: string,
  model: string,
): Promise<void> {
  await tx.query(
    `UPDATE document SET embed_model = $3, updated_at = now() WHERE tenant_id = $1 AND id = $2`,
    [tenantId, documentId, model],
  );
}

export async function documentWords(
  tx: Db,
  tenantId: string,
  documentId: string,
): Promise<Record<string, string>> {
  const row = (
    await tx.query(`SELECT words FROM document WHERE tenant_id = $1 AND id = $2`, [
      tenantId,
      documentId,
    ])
  ).rows[0];
  return (row?.words as Record<string, string> | undefined) ?? {};
}

export interface LibraryHit {
  id: string;
  documentId: string;
  title: string;
  page: number;
  kind: 'passage' | 'alarm' | 'signal';
  code: string | null;
  section: string | null;
  body: string;
}

const HIT_COLUMNS = `c.id, c.document_id, d.title, c.page, c.kind, c.code, c.section, c.body`;
const toHit = (r: Record<string, unknown>): LibraryHit => ({
  id: r.id as string,
  documentId: r.document_id as string,
  title: r.title as string,
  page: Number(r.page),
  kind: r.kind as LibraryHit['kind'],
  code: (r.code as string | null) ?? null,
  section: (r.section as string | null) ?? null,
  body: r.body as string,
});
/** Only what may be shown: ready manuals, rows that are not withheld. */
const SHOWN = `c.tenant_id = $1 AND c.document_id = ANY($2::uuid[]) AND d.status = 'ready' AND d.replaced_at IS NULL
  AND NOT c.restricted`;

/** Alarm and signal rows with exactly these codes, alarms first. */
/** A signal asked about ("X0.7") is also found in the alarm rows whose cause names it, as a whole code. */
const mentions = (codes: readonly string[]): string[] =>
  codes
    .filter((c) => /^[XYFGR]\d{1,4}\.\d$/.test(c))
    .map((c) => `(^|[^A-Z0-9])${c.replace('.', '\\s?\\.\\s?')}([^0-9]|$)`);

export async function chunksByCode(
  tx: Db,
  tenantId: string,
  search: { documentIds: string[]; codes: string[]; limit: number },
): Promise<LibraryHit[]> {
  if (search.documentIds.length === 0 || search.codes.length === 0) return [];
  const rows = (
    await tx.query(
      `SELECT ${HIT_COLUMNS} FROM document_chunk c
         JOIN document d ON d.tenant_id = c.tenant_id AND d.id = c.document_id
        WHERE ${SHOWN}
          AND (c.code = ANY($3::text[])
               OR (c.kind <> 'passage' AND EXISTS (SELECT 1 FROM unnest($5::text[]) m WHERE c.body ~ m)))
        ORDER BY (c.code = ANY($3::text[])) DESC, (c.kind = 'alarm') DESC,
                 array_position($3::text[], c.code), c.page, c.seq
        LIMIT $4`,
      [tenantId, search.documentIds, search.codes, search.limit, mentions(search.codes)],
    )
  ).rows;
  return rows.map(toHit);
}

/** Word search (any word may match), as 0085 does, but skipping withheld rows. */
export async function chunksByWords(
  tx: Db,
  tenantId: string,
  search: { documentIds: string[]; words: string[]; limit: number },
): Promise<LibraryHit[]> {
  if (search.documentIds.length === 0 || search.words.length === 0) return [];
  const rows = (
    await tx.query(
      `WITH q AS (
         SELECT to_tsquery('english', string_agg(quote_literal(w), ' | ')) AS query FROM unnest($3::text[]) AS w
       )
       SELECT ${HIT_COLUMNS} FROM document_chunk c
         JOIN document d ON d.tenant_id = c.tenant_id AND d.id = c.document_id
         CROSS JOIN q
        WHERE ${SHOWN} AND q.query IS NOT NULL AND c.search @@ q.query
        ORDER BY ts_rank_cd(c.search, q.query) DESC, c.page, c.seq
        LIMIT $4`,
      [tenantId, search.documentIds, search.words, search.limit],
    )
  ).rows;
  return rows.map(toHit);
}

/** Meaning search: nearest vectors by cosine distance, with the similarity (1 is the same meaning). */
export async function chunksByMeaning(
  tx: Db,
  tenantId: string,
  search: { documentIds: string[]; vector: string; limit: number },
): Promise<(LibraryHit & { similarity: number })[]> {
  if (search.documentIds.length === 0) return [];
  const rows = (
    await tx.query(
      `SELECT ${HIT_COLUMNS}, 1 - (c.embedding <=> $3::vector) AS similarity
         FROM document_chunk c
         JOIN document d ON d.tenant_id = c.tenant_id AND d.id = c.document_id
        WHERE ${SHOWN} AND c.embedding IS NOT NULL
        ORDER BY c.embedding <=> $3::vector, c.page, c.seq
        LIMIT $4`,
      [tenantId, search.documentIds, search.vector, search.limit],
    )
  ).rows;
  return rows.map((r) => ({ ...toHit(r), similarity: Number(r.similarity) }));
}
