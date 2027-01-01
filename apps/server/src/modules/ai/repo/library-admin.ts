import type { PoolClient } from 'pg';

type Db = Pick<PoolClient, 'query'>;

/** SQL an admin's manual screens use (ADR 0166): pages and their check, pictures, word pairs, withheld rows. */

export interface PageInfoRow {
  page: number;
  kind: 'text' | 'scan' | 'drawing' | 'blank';
  rotation: number;
  confidence: number | null;
  codes: string[];
  unsure: string[];
  status: 'ok' | 'check' | 'checked';
  checkedAt: Date | null;
  withheld: boolean;
}

export async function pagesOf(
  tx: Db,
  tenantId: string,
  documentId: string,
): Promise<PageInfoRow[]> {
  const rows = (
    await tx.query(
      `SELECT dp.page, dp.kind, dp.rotation, dp.confidence, dp.codes, dp.unsure, dp.status, dp.checked_at,
              EXISTS (SELECT 1 FROM document_chunk c
                       WHERE c.tenant_id = dp.tenant_id AND c.document_id = dp.document_id AND c.page = dp.page
                         AND c.restricted) AS withheld
         FROM document_page dp
        WHERE dp.tenant_id = $1 AND dp.document_id = $2
        ORDER BY dp.page`,
      [tenantId, documentId],
    )
  ).rows;
  return rows.map((r) => ({
    page: Number(r.page),
    kind: r.kind as PageInfoRow['kind'],
    rotation: Number(r.rotation),
    confidence: r.confidence === null ? null : Number(r.confidence),
    codes: r.codes as string[],
    unsure: r.unsure as string[],
    status: r.status as PageInfoRow['status'],
    checkedAt: (r.checked_at as Date | null) ?? null,
    withheld: Boolean(r.withheld),
  }));
}

export async function pageText(
  tx: Db,
  tenantId: string,
  documentId: string,
  page: number,
): Promise<string | null> {
  const row = (
    await tx.query(
      `SELECT body FROM document_page WHERE tenant_id = $1 AND document_id = $2 AND page = $3`,
      [tenantId, documentId, page],
    )
  ).rows[0];
  return row ? (row.body as string) : null;
}

/** A page's picture, and whether any of its rows is withheld (only a manager may then see it). */
export async function pagePicture(
  tx: Db,
  tenantId: string,
  documentId: string,
  page: number,
): Promise<{ image: Buffer; type: string; withheld: boolean } | null> {
  const row = (
    await tx.query(
      `SELECT p.image, p.image_type,
              EXISTS (SELECT 1 FROM document_chunk c
                       WHERE c.tenant_id = p.tenant_id AND c.document_id = p.document_id AND c.page = p.page
                         AND c.restricted) AS withheld
         FROM document_page p
        WHERE p.tenant_id = $1 AND p.document_id = $2 AND p.page = $3 AND p.image IS NOT NULL`,
      [tenantId, documentId, page],
    )
  ).rows[0];
  return row
    ? {
        image: row.image as Buffer,
        type: row.image_type as string,
        withheld: Boolean(row.withheld),
      }
    : null;
}

/** Which of these pages have a picture. */
export async function pagesWithPicture(
  tx: Db,
  tenantId: string,
  pages: { documentId: string; page: number }[],
): Promise<Set<string>> {
  if (pages.length === 0) return new Set();
  const rows = (
    await tx.query(
      `SELECT p.document_id, p.page FROM document_page p
         JOIN jsonb_to_recordset($2::jsonb) AS q(document_id uuid, page int)
           ON q.document_id = p.document_id AND q.page = p.page
        WHERE p.tenant_id = $1 AND p.image IS NOT NULL`,
      [tenantId, JSON.stringify(pages.map((p) => ({ document_id: p.documentId, page: p.page })))],
    )
  ).rows;
  return new Set(rows.map((r) => `${r.document_id as string}:${Number(r.page)}`));
}

/** A page marked checked by a person; a corrected text replaces the reading. */
export async function checkPage(
  tx: Db,
  tenantId: string,
  check: { documentId: string; page: number; loginId: string; text?: string },
): Promise<boolean> {
  const result = await tx.query(
    `UPDATE document_page
        SET status = 'checked', checked_by_login_id = $4, checked_at = now(), body = coalesce($5, body),
            unsure = CASE WHEN $5::text IS NULL THEN unsure ELSE '{}' END, updated_at = now()
      WHERE tenant_id = $1 AND document_id = $2 AND page = $3`,
    [tenantId, check.documentId, check.page, check.loginId, check.text ?? null],
  );
  if ((result.rowCount ?? 0) === 0) return false;
  // The manual shows "Checked by, on" once no page waits.
  await tx.query(
    `UPDATE document d SET checked_by_login_id = $3, checked_at = now(), updated_at = now()
      WHERE d.tenant_id = $1 AND d.id = $2
        AND NOT EXISTS (SELECT 1 FROM document_page p
                         WHERE p.tenant_id = d.tenant_id AND p.document_id = d.id AND p.status = 'check')`,
    [tenantId, check.documentId, check.loginId],
  );
  return true;
}

export async function updateDocument(
  tx: Db,
  tenantId: string,
  id: string,
  change: { title?: string; kind?: string; modelKeys?: string[]; words?: Record<string, string> },
): Promise<boolean> {
  const result = await tx.query(
    `UPDATE document SET title = coalesce($3, title), kind = coalesce($4, kind),
            model_keys = coalesce($5, model_keys), words = coalesce($6, words), updated_at = now()
      WHERE tenant_id = $1 AND id = $2`,
    [
      tenantId,
      id,
      change.title ?? null,
      change.kind ?? null,
      change.modelKeys ?? null,
      change.words === undefined ? null : JSON.stringify(change.words),
    ],
  );
  return (result.rowCount ?? 0) > 0;
}

export interface WithheldRow {
  id: string;
  documentId: string;
  title: string;
  page: number;
  kind: 'passage' | 'alarm' | 'signal';
  code: string | null;
  section: string | null;
  body: string;
}

export async function withheldRows(
  tx: Db,
  tenantId: string,
  documentId: string,
): Promise<WithheldRow[]> {
  const rows = (
    await tx.query(
      `SELECT c.id, c.document_id, d.title, c.page, c.kind, c.code, c.section, c.body
         FROM document_chunk c JOIN document d ON d.tenant_id = c.tenant_id AND d.id = c.document_id
        WHERE c.tenant_id = $1 AND c.document_id = $2 AND c.restricted
        ORDER BY c.page, c.seq LIMIT 500`,
      [tenantId, documentId],
    )
  ).rows;
  return rows.map((r) => ({
    id: r.id as string,
    documentId: r.document_id as string,
    title: r.title as string,
    page: Number(r.page),
    kind: r.kind as WithheldRow['kind'],
    code: (r.code as string | null) ?? null,
    section: (r.section as string | null) ?? null,
    body: r.body as string,
  }));
}

export async function setWithheld(
  tx: Db,
  tenantId: string,
  rowId: string,
  withheld: boolean,
): Promise<string | null> {
  // A withheld row keeps no vector (it is never sent to the reader); a released one gets its vector from the next
  // embed job. Returns the row's manual, or null when there is no such row.
  const result = await tx.query(
    `UPDATE document_chunk
        SET restricted = $3, embedding = CASE WHEN $3 THEN NULL ELSE embedding END, updated_at = now()
      WHERE tenant_id = $1 AND id = $2
      RETURNING document_id`,
    [tenantId, rowId, withheld],
  );
  return (result.rows[0]?.document_id as string | undefined) ?? null;
}
