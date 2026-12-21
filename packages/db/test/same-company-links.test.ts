import type { Client } from 'pg';
import type { StartedPostgreSqlContainer } from '@testcontainers/postgresql';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { startMigratedDb } from './migrated.js';

// ADR 0247: a link from one company table to another must name the company, so the schema itself refuses a row that
// points at another company's row. A one-column key may stay for its ON DELETE rule, beside a (tenant_id, column) twin.
const UNGUARDED = `
  SELECT cl.relname || '.' || att.attname AS link
    FROM pg_constraint con
    JOIN pg_class cl ON cl.oid = con.conrelid
    JOIN pg_namespace n ON n.oid = cl.relnamespace AND n.nspname = 'public'
    JOIN pg_attribute att ON att.attrelid = con.conrelid AND att.attnum = con.conkey[1]
    JOIN pg_attribute ten ON ten.attrelid = con.conrelid AND ten.attname = 'tenant_id'
   WHERE con.contype = 'f' AND array_length(con.conkey, 1) = 1
     AND EXISTS (SELECT 1 FROM pg_attribute WHERE attrelid = con.confrelid AND attname = 'tenant_id')
     AND NOT EXISTS (SELECT 1 FROM pg_constraint twin
                      WHERE twin.contype = 'f' AND twin.conrelid = con.conrelid AND twin.confrelid = con.confrelid
                        AND twin.conkey = ARRAY[ten.attnum, att.attnum]::int2[])
   ORDER BY 1`;

const A = '10000000-0000-0000-0000-000000000001';
const B = '20000000-0000-0000-0000-000000000001';

let container: StartedPostgreSqlContainer;
let db: Client;

beforeAll(async () => {
  ({ container, client: db } = await startMigratedDb());
}, 180_000);

afterAll(async () => {
  await db?.end();
  await container?.stop();
});

describe('links between company tables', () => {
  it('every one names the company', async () => {
    const result = await db.query(UNGUARDED);
    expect(result.rows.map((row) => row.link)).toEqual([]);
  });

  it('refuses an asset register owner or an intervention decider from another company', async () => {
    const other = (await db.query('SELECT id FROM person WHERE tenant_id = $1 LIMIT 1', [B]))
      .rows[0]?.id;
    expect(other).toBeDefined();
    await db.query('BEGIN');
    for (const sql of [
      "INSERT INTO asset_register (tenant_id, kind, owner_person_id) VALUES ($1, 'amc', $2)",
      `UPDATE intervention SET decided_by_person_id = $2 WHERE tenant_id = $1
         AND id = (SELECT id FROM intervention WHERE tenant_id = $1 LIMIT 1)`,
    ]) {
      await db.query('SAVEPOINT attempt');
      const error = await db.query(sql, [A, other]).then(
        (r) => (r.rowCount === 0 ? 'no row' : null),
        (e: Error) => e.message,
      );
      await db.query('ROLLBACK TO SAVEPOINT attempt');
      if (error !== 'no row') expect(error, sql).toMatch(/foreign key/);
    }
    await db.query('ROLLBACK');
  });
});
