import type { PoolClient } from 'pg';

type Db = Pick<PoolClient, 'query'>;

export interface PersonSearchRow {
  id: string;
  name: string;
  title: string | null;
  team: 'maintenance' | 'production' | 'vendor';
}

/**
 * People whose name, short name or title holds the text, names that start with it first. Only people who are on the
 * plant's list today: nobody erased (ADR 0059), switched off, or still pending from an import.
 */
export async function searchPeople(
  tx: Db,
  tenantId: string,
  like: string,
  limit: number,
): Promise<PersonSearchRow[]> {
  return (
    await tx.query(
      `SELECT id, name, title, team FROM person
        WHERE tenant_id = $1 AND active AND NOT pending
          AND erasure_hash IS NULL AND lower(trim(name)) <> 'former staff'
          AND lower(concat_ws(' ', name, short_name, title)) LIKE $2 ESCAPE '\\'
        ORDER BY CASE WHEN lower(name) LIKE substr($2, 2) ESCAPE '\\' THEN 0 ELSE 1 END, name, id
        LIMIT $3`,
      [tenantId, like, limit],
    )
  ).rows;
}
