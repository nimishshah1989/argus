import { readFileSync } from 'node:fs';
import type { Client } from 'pg';
import type { StartedPostgreSqlContainer } from '@testcontainers/postgresql';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { startMigratedDb } from './migrated.js';

/**
 * Migration 0162: the app no longer prints Cosmos's form numbers as every company's default, so Cosmos's are copied
 * into its own `audit.forms` setting, only where it has typed none. It runs as a login row security filters (like the
 * database owner on RDS), so it must name the company itself. Every other company is left as it is.
 */
const MIGRATION = readFileSync(
  new URL('../migrations/0162_company_form_numbers.sql', import.meta.url),
  'utf8',
);
const COSMOS = '10000000-0000-0000-0000-000000000001';
const OTHER = '20000000-0000-0000-0000-000000000001';

let container: StartedPostgreSqlContainer;
let db: Client;

const formsOf = async (tenant: string): Promise<unknown> =>
  (
    await db.query("SELECT value FROM setting WHERE tenant_id = $1 AND key = 'audit.forms'", [
      tenant,
    ])
  ).rows[0]?.value ?? null;

/** As a login without a row security bypass, the way the release runs migrations on RDS. */
async function migrate(): Promise<void> {
  await db.query('SET ROLE form_migrator');
  try {
    await db.query(MIGRATION);
  } finally {
    await db.query('RESET ROLE');
  }
}

beforeAll(async () => {
  ({ container, client: db } = await startMigratedDb({
    through: '0153_service_types.sql',
    seed: false,
  }));
  await db.query(
    "INSERT INTO tenant (id, slug, name) VALUES ($1, 'cosmos', 'Cosmos Test'), ($2, 'resource', 'Resource Test')",
    [COSMOS, OTHER],
  );
  // Cosmos has typed its own number for the machine register and a revision for the PM plan; nothing else.
  await db.query("INSERT INTO setting (tenant_id, key, value) VALUES ($1, 'audit.forms', $2)", [
    COSMOS,
    JSON.stringify({
      machines: { formNo: 'QA-1', title: 'Our machinery list' },
      pm: { revision: '3' },
    }),
  ]);
  await db.query('CREATE ROLE form_migrator NOSUPERUSER NOBYPASSRLS');
  await db.query('GRANT SELECT ON tenant TO form_migrator');
  await db.query('GRANT SELECT, INSERT, UPDATE ON setting TO form_migrator');
}, 180_000);

afterAll(async () => {
  await db?.end();
  await container?.stop();
});

describe('migration 0162: Cosmos keeps its form numbers in its own setting', () => {
  it('fills only the numbers Cosmos has not typed, keeping everything it has', async () => {
    await migrate();
    expect(await formsOf(COSMOS)).toEqual({
      machines: { formNo: 'QA-1', title: 'Our machinery list' },
      pm: { revision: '3', formNo: 'CE-MTN-F-02' },
      breakdowns: { formNo: 'CE-MTN-F-04' },
      pmReport: { formNo: 'CE-MTN-F-10' },
    });
  });

  it('gives no other company any number', async () => {
    expect(await formsOf(OTHER)).toBeNull();
  });

  it('changes nothing when run again', async () => {
    const before = await formsOf(COSMOS);
    await migrate();
    expect(await formsOf(COSMOS)).toEqual(before);
  });

  it('does nothing in a database without Cosmos', async () => {
    await db.query("UPDATE tenant SET slug = 'cosmos-old' WHERE id = $1", [COSMOS]);
    await db.query("DELETE FROM setting WHERE key = 'audit.forms'");
    await migrate();
    expect(await formsOf(COSMOS)).toBeNull();
    expect(await formsOf(OTHER)).toBeNull();
  });
});
