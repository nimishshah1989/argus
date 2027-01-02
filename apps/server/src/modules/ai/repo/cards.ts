import type { PoolClient } from 'pg';
import type { AlarmCard, BlockReason, CardStatus } from '@uptimo/domain/repair-cards';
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

export interface StoredCard {
  id: string;
  documentId: string;
  status: CardStatus;
  blocked: BlockReason[];
  card: AlarmCard;
  machineIds: string[];
  checkedAt: string | null;
}

const CARD_COLUMNS = `id, document_id, card_status, card_blocked, card, card_machine_ids, card_checked_at`;

function storedCard(r: Record<string, unknown>): StoredCard {
  return {
    id: r.id as string,
    documentId: r.document_id as string,
    status: r.card_status as CardStatus,
    blocked: r.card_blocked as BlockReason[],
    card: r.card as AlarmCard,
    machineIds: r.card_machine_ids as string[],
    checkedAt: r.card_checked_at ? new Date(r.card_checked_at as string).toISOString() : null,
  };
}

/** One row's repair card, or null when the row has none. */
export async function readCard(tx: Db, tenantId: string, id: string): Promise<StoredCard | null> {
  const row = (
    await tx.query(
      `SELECT ${CARD_COLUMNS} FROM document_chunk WHERE tenant_id = $1 AND id = $2 AND card IS NOT NULL`,
      [tenantId, id],
    )
  ).rows[0];
  return row ? storedCard(row) : null;
}

/**
 * A person's check: the card with every step's safety set, for these machines. A blocked card is never checked (the
 * row is left as it is and null comes back). The machines are checked against the tenant by migration 0087's trigger.
 */
export async function saveCheck(
  tx: Db,
  tenantId: string,
  id: string,
  check: { card: AlarmCard; machineIds: string[]; loginId: string },
): Promise<StoredCard | null> {
  const row = (
    await tx.query(
      `UPDATE document_chunk
          SET card = $3, card_status = 'checked', card_machine_ids = $4, card_checked_by_login_id = $5,
              card_checked_at = now()
        WHERE tenant_id = $1 AND id = $2 AND card IS NOT NULL AND card_status <> 'blocked'
        RETURNING ${CARD_COLUMNS}`,
      [tenantId, id, JSON.stringify(check.card), check.machineIds, check.loginId],
    )
  ).rows[0];
  return row ? storedCard(row) : null;
}
