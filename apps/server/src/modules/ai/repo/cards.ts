import type { PoolClient } from 'pg';
import { cardOf } from '../manuals/cards.js';
import type { NewChunk } from './manuals.js';

type Db = Pick<PoolClient, 'query'>;

/** SQL helpers for repair cards (ADR 0167) shared by a manual's first reading and a recut. */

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
export function withCard(c: NewChunk, unsure: readonly string[]) {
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
