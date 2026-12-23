import type { PoolClient } from 'pg';
import type { PmDraftReply, PmDraftWrite } from '@uptimo/shared';

type Db = Pick<PoolClient, 'query'>;

/** Where an open PM job stands for a draft save: missing, not a PM job, ended, or open. */
export type PmDraftTarget = 'missing' | 'not-pm' | 'ended' | 'open';

/** Locks the ticket row for the save and says whether a draft may be saved on it (ADR 0276 rule 4). */
export async function pmDraftTarget(
  tx: Db,
  tenantId: string,
  ticketId: string,
): Promise<PmDraftTarget> {
  const row = (
    await tx.query(
      'SELECT raised_channel, status FROM ticket WHERE tenant_id = $1 AND id = $2 FOR UPDATE',
      [tenantId, ticketId],
    )
  ).rows[0] as { raised_channel: string | null; status: string } | undefined;
  if (!row) return 'missing';
  if (row.raised_channel !== 'pm') return 'not-pm';
  return row.status === 'closed' || row.status === 'cancelled' ? 'ended' : 'open';
}

/** Writes the whole draft over the last one; the time and person are the server's. */
export async function savePmDraft(
  tx: Db,
  q: {
    tenantId: string;
    ticketId: string;
    personId: string | null;
    draft: PmDraftWrite;
    now: Date;
  },
): Promise<PmDraftReply> {
  const reply: PmDraftReply = {
    undone: [...new Set(q.draft.undone)],
    readings: q.draft.readings,
    notes: q.draft.notes,
    sectionComments: q.draft.sectionComments,
    comments: q.draft.comments?.trim() || null,
    undoneReason: q.draft.undoneReason?.trim() || null,
    savedAt: q.now.toISOString(),
    savedByPersonId: q.personId,
  };
  await tx.query('UPDATE ticket SET pm_draft = $3::jsonb WHERE tenant_id = $1 AND id = $2', [
    q.tenantId,
    q.ticketId,
    JSON.stringify(reply),
  ]);
  return reply;
}

/** The job's saved draft, or null. */
export async function loadPmDraft(
  tx: Db,
  tenantId: string,
  ticketId: string,
): Promise<PmDraftReply | null> {
  const row = (
    await tx.query('SELECT pm_draft FROM ticket WHERE tenant_id = $1 AND id = $2', [
      tenantId,
      ticketId,
    ])
  ).rows[0] as { pm_draft: PmDraftReply | null } | undefined;
  return row?.pm_draft ?? null;
}

/** The close stored the finished report: the draft has done its job. */
export async function clearPmDraft(tx: Db, tenantId: string, ticketId: string): Promise<void> {
  await tx.query('UPDATE ticket SET pm_draft = NULL WHERE tenant_id = $1 AND id = $2', [
    tenantId,
    ticketId,
  ]);
}
