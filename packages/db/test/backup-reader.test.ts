import { execFile } from 'node:child_process';
import { pgvectorContainer } from './pg-container.js';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import type { StartedPostgreSqlContainer } from '@testcontainers/postgresql';
import { Client } from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

/**
 * Migration 0016 seen the way the weekly dump uses it on RDS: the database is migrated and owned by a login that is
 * not a superuser and cannot bypass row security (the RDS master), every table forces row security, and
 * infra/instance/dump.sh runs `pg_dump --role=app_backup --enable-row-security` after its own readiness query
 * (READY_SQL, read from dump.sh itself so the test checks the query the server runs).
 */
const execFileAsync = promisify(execFile);
const ROOT = fileURLToPath(new URL('../../../', import.meta.url));
const SEED = readFileSync(new URL('./seed.sql', import.meta.url), 'utf8');
const DUMP_SH = readFileSync(new URL('../../../infra/instance/dump.sh', import.meta.url), 'utf8');
const READY_SQL = /READY_SQL="\$\(cat <<'SQL'\n([\s\S]*?)\nSQL\n\)"/.exec(DUMP_SH)?.[1] ?? '';
const OWNER_PASSWORD = 'backup-owner-password';

let container: StartedPostgreSqlContainer;
let ownerUrl: string;
let work: string;

function databaseUrl(base: string, name: string): string {
  const url = new URL(base);
  url.pathname = `/${name}`;
  return url.toString();
}

async function withClient<T>(url: string, run: (c: Client) => Promise<T>): Promise<T> {
  const client = new Client({ connectionString: url });
  await client.connect();
  try {
    return await run(client);
  } finally {
    await client.end();
  }
}

/** Every table of the given schemas with its exact row count, read as the superuser (no row security). */
async function counts(url: string): Promise<Record<string, number>> {
  return withClient(url, async (c) => {
    const tables = await c.query(
      `SELECT format('%I.%I', schemaname, tablename) AS t FROM pg_tables
       WHERE schemaname IN ('public', 'pgboss') ORDER BY 1`,
    );
    const out: Record<string, number> = {};
    for (const { t } of tables.rows as Array<{ t: string }>)
      out[t] = (await c.query(`SELECT count(*)::int AS n FROM ${t}`)).rows[0].n as number;
    return out;
  });
}

const ready = () => withClient(ownerUrl, async (c) => (await c.query(READY_SQL)).rows[0].ready);

beforeAll(async () => {
  container = await pgvectorContainer().start();
  await withClient(container.getConnectionUri(), async (admin) => {
    await admin.query(
      `CREATE ROLE backup_owner LOGIN CREATEDB CREATEROLE PASSWORD '${OWNER_PASSWORD}'`,
    );
    await admin.query('CREATE DATABASE backups OWNER backup_owner');
  });
  const owner = new URL(container.getConnectionUri());
  owner.username = 'backup_owner';
  owner.password = OWNER_PASSWORD;
  owner.pathname = '/backups';
  ownerUrl = owner.toString();
  await execFileAsync('pnpm', ['tsx', 'scripts/migrate.ts'], {
    cwd: ROOT,
    env: { ...process.env, MIGRATION_DATABASE_URL: ownerUrl, MIGRATION_ADOPT_THROUGH: '' },
    maxBuffer: 1024 * 1024,
  });
  await withClient(databaseUrl(container.getConnectionUri(), 'backups'), (c) => c.query(SEED));
  work = mkdtempSync(join(tmpdir(), 'backup-reader-'));
}, 180_000);

afterAll(async () => {
  if (work) rmSync(work, { recursive: true, force: true });
  await container?.stop();
});

describe('weekly dump through app_backup (migration 0016)', () => {
  it('reads READY_SQL out of dump.sh', () => {
    expect(READY_SQL).toMatch(/app_backup/);
  });

  it('as built before 0016, the owner cannot dump: row security stops pg_dump (the failure seen on AWS)', async () => {
    await expect(
      execFileAsync('pg_dump', [ownerUrl, '-Fc', '-f', join(work, 'plain.dump')]),
    ).rejects.toThrow(/row-level security/);
  });

  it('dumps every row of every table through app_backup, and the dump restores with equal counts', async () => {
    expect(await ready()).toBe('ok');
    const file = join(work, 'backup.dump');
    await execFileAsync('pg_dump', [
      ownerUrl,
      '--role=app_backup',
      '--enable-row-security',
      '-Fc',
      '-f',
      file,
    ]);
    const superUrl = databaseUrl(container.getConnectionUri(), 'backups');
    await withClient(container.getConnectionUri(), (c) => c.query('CREATE DATABASE restored'));
    const restoredUrl = databaseUrl(container.getConnectionUri(), 'restored');
    const { stderr } = await execFileAsync('pg_restore', [
      '-d',
      restoredUrl,
      '--no-owner',
      '--no-privileges',
      file,
    ]).catch((error: { stderr: string }) => ({ stderr: error.stderr }));
    const realErrors = stderr
      .split('\n')
      .filter((line) => line.startsWith('pg_restore: error:') && !/already exists/i.test(line))
      // A pg_dump newer than the server writes `SET transaction_timeout`; the one known harmless difference
      // (the same rule as realRestoreErrors in scripts/restore-drill.ts).
      .filter(
        (line) => !line.endsWith('unrecognized configuration parameter "transaction_timeout"'),
      );
    expect(realErrors).toEqual([]);
    const source = await counts(superUrl);
    expect(source['public.ticket']).toBeGreaterThan(0);
    expect(source['public.tenant']).toBe(2);
    expect(await counts(restoredUrl)).toEqual(source);
  }, 120_000);

  it('only the migrating login may act as app_backup, and app_backup cannot write', async () => {
    const api = new URL(ownerUrl);
    api.username = 'app_api';
    api.password = 'api-test-password';
    await withClient(container.getConnectionUri(), (c) =>
      c.query("ALTER ROLE app_api LOGIN PASSWORD 'api-test-password'"),
    );
    await withClient(api.toString(), async (c) => {
      await expect(c.query('SET ROLE app_backup')).rejects.toThrow(/permission denied/);
    });
    await withClient(ownerUrl, async (c) => {
      await c.query('SET ROLE app_backup');
      await expect(c.query("UPDATE tenant SET name = 'x'")).rejects.toThrow(/permission denied/);
      await expect(c.query('DELETE FROM ticket')).rejects.toThrow(/permission denied/);
    });
  });

  it('refuses to dump while a row-secured table lacks the policy: pg_dump would write it empty', async () => {
    await withClient(ownerUrl, async (c) => {
      await c.query('CREATE TABLE later_table (tenant_id uuid)');
      await c.query('ALTER TABLE later_table ENABLE ROW LEVEL SECURITY');
      await c.query('ALTER TABLE later_table FORCE ROW LEVEL SECURITY');
    });
    try {
      // Default privileges give it SELECT; the missing policy is what must be caught.
      expect(await ready()).toBe('tables app_backup cannot fully read: later_table');
    } finally {
      await withClient(ownerUrl, (c) => c.query('DROP TABLE later_table'));
    }
    expect(await ready()).toBe('ok');
  });

  it('refuses a policy that filters rows, and a restrictive policy that would narrow a full one', async () => {
    await withClient(ownerUrl, async (c) => {
      await c.query('CREATE TABLE later_table (tenant_id uuid)');
      await c.query('ALTER TABLE later_table ENABLE ROW LEVEL SECURITY');
      await c.query(
        'CREATE POLICY backup_read ON later_table FOR SELECT TO app_backup USING (tenant_id IS NULL)',
      );
    });
    try {
      expect(await ready()).toBe('tables app_backup cannot fully read: later_table');
      await withClient(ownerUrl, async (c) => {
        await c.query('DROP POLICY backup_read ON later_table');
        await c.query(
          'CREATE POLICY backup_read ON later_table FOR SELECT TO app_backup USING (true)',
        );
        await c.query(
          'CREATE POLICY narrow ON later_table AS RESTRICTIVE FOR SELECT USING (tenant_id IS NULL)',
        );
      });
      expect(await ready()).toBe('tables app_backup cannot fully read: later_table');
    } finally {
      await withClient(ownerUrl, (c) => c.query('DROP TABLE later_table'));
    }
    expect(await ready()).toBe('ok');
  });
});
