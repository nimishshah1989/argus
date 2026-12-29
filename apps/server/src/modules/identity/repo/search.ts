import type { PoolClient } from 'pg';
import { searchRank } from '@uptimo/domain/search';

type Db = Pick<PoolClient, 'query'>;

export interface PersonSearchRow {
  id: string;
  name: string;
  title: string | null;
  team: 'maintenance' | 'production' | 'vendor';
}

/**
 * People whose name, short name or title match the text the way every Uptimo search does (ADR 0353): words in any
 * order ("fitter asha"), a small typing mistake allowed ("Ashaa"), names that are or start with the text first. A
 * plant's list is a few hundred people, so it is read whole and ranked here. Only people who are on the plant's list
 * today: nobody erased (ADR 0059), switched off, or still pending from an import.
 */
export async function searchPeople(
  tx: Db,
  tenantId: string,
  text: string,
  limit: number,
): Promise<PersonSearchRow[]> {
  const rows: (PersonSearchRow & { short_name: string | null })[] = (
    await tx.query(
      `SELECT id, name, short_name, title, team FROM person
        WHERE tenant_id = $1 AND active AND NOT pending
          AND erasure_hash IS NULL AND lower(trim(name)) <> 'former staff'
        ORDER BY name, id`,
      [tenantId],
    )
  ).rows;
  return searchRank(rows, text, (p) => [p.name, p.short_name, p.title])
    .slice(0, limit)
    .map(({ id, name, title, team }) => ({ id, name, title, team }));
}
