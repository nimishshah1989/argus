import type { PoolClient } from 'pg';
import {
  PM_OCCURRENCE_OPEN_STATES,
  pmStoredRequestSchema,
  type PmStoredRequest,
} from '@uptimo/shared';

type Db = Pick<PoolClient, 'query'>;

/** What the column holds as requests; an entry of another shape is dropped, never shown half read. */
function requestsOf(value: unknown): PmStoredRequest[] {
  const parsed = pmStoredRequestSchema.array().safeParse(value);
  return parsed.success ? parsed.data : [];
}

/** The requests of each PM date, by its id; a date with none is absent. */
export async function requestsByOccurrence(
  tx: Db,
  tenantId: string,
  ids: readonly string[],
): Promise<Map<string, PmStoredRequest[]>> {
  if (ids.length === 0) return new Map();
  const rows = (
    await tx.query(
      `SELECT id, requests FROM pm_occurrence
        WHERE tenant_id = $1 AND id = ANY($2::uuid[]) AND requests <> '[]'::jsonb`,
      [tenantId, ids],
    )
  ).rows as { id: string; requests: unknown }[];
  return new Map(rows.map((row) => [row.id, requestsOf(row.requests)]));
}

/** Stores the whole list. The caller holds the date's row lock, so two people writing at once lose nothing. */
export async function saveRequests(
  tx: Db,
  tenantId: string,
  id: string,
  requests: readonly PmStoredRequest[],
): Promise<void> {
  await tx.query(
    `UPDATE pm_occurrence SET requests = $3::jsonb, updated_at = now() WHERE tenant_id = $1 AND id = $2`,
    [tenantId, id, JSON.stringify(requests)],
  );
}

/**
 * The PMs the Floor may list, by id: every open date planned up to `through` (a late one too), every PM done on or
 * after `doneSince`, and each missed or cancelled date that holds a request and changed on or after `changedSince`.
 */
export async function upcomingIds(
  tx: Db,
  tenantId: string,
  range: { through: string; doneSince: string; changedSince: Date },
): Promise<string[]> {
  const rows = (
    await tx.query(
      `SELECT id FROM pm_occurrence
        WHERE tenant_id = $1
          AND ((state = ANY($2::text[]) AND planned_on <= $3::date)
            OR (state = 'done' AND done_on >= $4::date)
            OR (state IN ('missed', 'cancelled') AND requests <> '[]'::jsonb AND updated_at >= $5))`,
      [tenantId, PM_OCCURRENCE_OPEN_STATES, range.through, range.doneSince, range.changedSince],
    )
  ).rows as { id: string }[];
  return rows.map((row) => row.id);
}
