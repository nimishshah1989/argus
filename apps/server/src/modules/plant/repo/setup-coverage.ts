import type { PoolClient } from 'pg';

type Db = Pick<PoolClient, 'query'>;

/**
 * How far a company's PM planning reaches (ADR 0361): its machines in use, and how many of them a full PM plan covers,
 * either their own or their machine type's. The machine types with no plan are named, so setup can say what is left.
 */
export async function pmPlanCoverage(
  tx: Db,
  tenantId: string,
): Promise<{ machines: number; covered: number; typesWithout: string[] }> {
  const rows = (
    await tx.query(
      `SELECT m.category, EXISTS (
                SELECT 1 FROM pm_plan p
                 WHERE p.tenant_id = m.tenant_id AND p.active AND p.pm_type_id IS NULL
                   AND (p.machine_id = m.id OR (p.machine_id IS NULL AND p.category = m.category))
              ) AS covered
         FROM machine m
        WHERE m.tenant_id = $1 AND m.status <> 'scrapped'`,
      [tenantId],
    )
  ).rows as { category: string | null; covered: boolean }[];
  const without = new Set(
    rows.filter((row) => !row.covered).map((row) => row.category ?? 'machines with no type'),
  );
  return {
    machines: rows.length,
    covered: rows.filter((row) => row.covered).length,
    typesWithout: [...without].sort((a, b) => a.localeCompare(b, 'en', { numeric: true })),
  };
}
