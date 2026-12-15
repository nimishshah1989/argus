import type { PoolClient } from 'pg';

/** The plant's own confirmed words (active glossary rows), newest first: hints for the speech service. */
export async function glossaryWords(
  tx: Pick<PoolClient, 'query'>,
  tenantId: string,
  limit: number,
): Promise<string[]> {
  const result = await tx.query(
    `SELECT source FROM glossary_term WHERE tenant_id = $1 AND active ORDER BY updated_at DESC, source LIMIT $2`,
    [tenantId, limit],
  );
  return result.rows.map((row) => row.source as string);
}
