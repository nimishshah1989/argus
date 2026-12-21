import type { PoolClient } from 'pg';

type Db = Pick<PoolClient, 'query'>;

/** A placeholder person an import made from a coded name ("Person 11"): never a real name. */
const CODED_NAME = '^Person [0-9]+$';

export interface Placeholder {
  id: string;
  name: string;
  /** Rows in other tables that point at this person, by `table.column`. Empty means nothing does. */
  references: Record<string, number>;
}

/**
 * Every `table.column` whose foreign key points at `person.id`, read from the catalogue so no table is forgotten.
 * A key over several columns (tenant and person) counts too: the column paired with `person.id` is the one returned.
 */
export async function personColumns(tx: Db): Promise<Array<{ table: string; column: string }>> {
  const result = await tx.query(
    `SELECT DISTINCT c.conrelid::regclass::text AS "table", child.attname AS "column"
       FROM pg_constraint c
       CROSS JOIN LATERAL unnest(c.conkey, c.confkey) AS pair(child_no, parent_no)
       JOIN pg_attribute child ON child.attrelid = c.conrelid AND child.attnum = pair.child_no
       JOIN pg_attribute parent ON parent.attrelid = c.confrelid AND parent.attnum = pair.parent_no
      WHERE c.contype = 'f' AND c.confrelid = 'person'::regclass AND parent.attname = 'id'
      ORDER BY 1, 2`,
  );
  return result.rows as Array<{ table: string; column: string }>;
}

/**
 * Active placeholder people with a coded name, each with what still points at it. Only one that nothing points at
 * is safe to switch off.
 */
export async function codedPlaceholders(tx: Db, tenantId: string): Promise<Placeholder[]> {
  const people = (
    await tx.query(
      `SELECT id, name FROM person
        WHERE tenant_id = $1 AND pending AND active AND name ~ $2 ORDER BY name`,
      [tenantId, CODED_NAME],
    )
  ).rows as Array<{ id: string; name: string }>;
  const found = new Map(
    people.map((p) => [p.id, { ...p, references: {} as Record<string, number> }]),
  );
  if (people.length === 0) return [];
  for (const { table, column } of await personColumns(tx)) {
    // Identifiers come from the catalogue, never from input; quote_ident-style quoting keeps odd names whole.
    const rows = (
      await tx.query(
        `SELECT "${column}" AS id, count(*)::int AS n FROM ${table}
          WHERE "${column}" = ANY($1::uuid[]) GROUP BY 1`,
        [people.map((p) => p.id)],
      )
    ).rows as Array<{ id: string; n: number }>;
    for (const row of rows)
      (found.get(row.id) as Placeholder).references[`${table}.${column}`] = row.n;
  }
  return [...found.values()];
}

/** Switches one placeholder off. The row stays: people are never deleted here. Returns false if it was not one. */
export async function deactivatePlaceholder(
  tx: Db,
  tenantId: string,
  id: string,
): Promise<boolean> {
  const result = await tx.query(
    `UPDATE person SET active = false, updated_at = now()
      WHERE tenant_id = $1 AND id = $2 AND pending AND active AND name ~ $3`,
    [tenantId, id, CODED_NAME],
  );
  return result.rowCount === 1;
}
