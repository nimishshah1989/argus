import type { PoolClient } from 'pg';

type Db = Pick<PoolClient, 'query'>;

/** One person who can be alerted: an active person with a login of their own (never a shared phone). */
export interface AlertPerson {
  id: string;
  name: string;
  role: string;
  /** The login's cell; null covers every cell. */
  cell: string | null;
  /** When any of this login's live sessions was last used; null when it has none. */
  seenAt: Date | null;
}

/**
 * Everyone the emergency chain (ADR 0185) may pick from, one row per personal login: the chain's rules (role, cell,
 * seen lately) are the safety module's and run on this list. A plant has hundreds of people at most.
 */
export async function alertPeople(tx: Db, tenantId: string): Promise<AlertPerson[]> {
  const rows = (
    await tx.query(
      `SELECT p.id, p.name, l.role, l.cell,
              (SELECT max(s.last_seen_at) FROM session s
                WHERE s.tenant_id = l.tenant_id AND s.login_id = l.id
                  AND s.revoked_at IS NULL AND s.expires_at > now()) AS seen_at
         FROM login l JOIN person p ON p.tenant_id = l.tenant_id AND p.id = l.person_id
        WHERE l.tenant_id = $1 AND NOT l.shared AND l.disabled_at IS NULL AND p.active
          AND p.erasure_hash IS NULL
        ORDER BY p.name, p.id`,
      [tenantId],
    )
  ).rows as { id: string; name: string; role: string; cell: string | null; seen_at: Date | null }[];
  return rows.map((r) => ({
    id: r.id,
    name: r.name,
    role: r.role,
    cell: r.cell,
    seenAt: r.seen_at,
  }));
}
