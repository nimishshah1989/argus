import type { PoolClient } from 'pg';
import { buildGlossary, type Glossary } from '@uptimo/domain/glossary';

/**
 * The glossary this plant's floor text is read with: the built-in table plus the plant's own confirmed spellings
 * (its active `glossary_term` rows). The order is fixed, so two reads of the same rows build the same glossary.
 */
export async function plantGlossary(
  tx: Pick<PoolClient, 'query'>,
  tenantId: string,
): Promise<Glossary> {
  const result = await tx.query(
    'SELECT source, english FROM glossary_term WHERE tenant_id = $1 AND active ORDER BY source',
    [tenantId],
  );
  return buildGlossary(
    result.rows.map((row) => ({ spelling: row.source as string, term: row.english as string })),
  );
}
