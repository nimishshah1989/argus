import { execFile } from 'node:child_process';
import { pgvectorContainer } from './pg-container.js';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import type { StartedPostgreSqlContainer } from '@testcontainers/postgresql';
import { Client } from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

/**
 * Migration 0060 (ADR 0125): a shared photo or document keeps its bytes in its `file` row, a file has a name, two
 * people have at most one direct conversation, and erasing a person cleans file names. Writes run as `app_user`; the
 * file is applied and reverted by the non-superuser owner the runner really uses.
 */
const execFileAsync = promisify(execFile);
const ROOT = fileURLToPath(new URL('../../../', import.meta.url));
const SEED = readFileSync(new URL('./seed.sql', import.meta.url), 'utf8');
const DOWN = readFileSync(
  new URL('../migrations/down/0060_conversation_files_direct.down.sql', import.meta.url),
  'utf8',
);
const A = '10000000-0000-0000-0000-000000000001';
const P1 = '10000000-0000-0000-0000-000000000002';
const OWNER_PASSWORD = 'conversation-owner-password';

let container: StartedPostgreSqlContainer;
let db: Client;
let ownerUrl: string;
let adminUrl: string;

const q = (sql: string, params: unknown[] = []) =>
  db.query(sql.replaceAll(':tenant', "current_setting('app.tenant_id')::uuid"), params);

const runMigration = () =>
  execFileAsync('pnpm', ['tsx', 'scripts/migrate.ts'], {
    cwd: ROOT,
    env: { ...process.env, MIGRATION_DATABASE_URL: ownerUrl, MIGRATION_ADOPT_THROUGH: '' },
    maxBuffer: 1024 * 1024,
  });

const insertFile = (kind: string, bytes: number, name: string | null = null) =>
  q(
    `INSERT INTO file (tenant_id, kind, s3_key, mime, bytes, sha256, content, name)
     VALUES (:tenant, $1, 'db:thread/' || gen_random_uuid(), 'application/octet-stream', $2, 'sha', $3, $4)
     RETURNING id`,
    [kind, bytes, Buffer.alloc(bytes), name],
  );

const directKey = (a: string, b: string) => [a, b].sort().join(':');

beforeAll(async () => {
  container = await pgvectorContainer().start();
  const admin = new Client({ connectionString: container.getConnectionUri() });
  await admin.connect();
  await admin.query(
    `CREATE ROLE conversation_owner LOGIN CREATEDB CREATEROLE PASSWORD '${OWNER_PASSWORD}'`,
  );
  await admin.query('CREATE DATABASE conversation OWNER conversation_owner');
  await admin.end();
  const owner = new URL(container.getConnectionUri());
  owner.username = 'conversation_owner';
  owner.password = OWNER_PASSWORD;
  owner.pathname = '/conversation';
  ownerUrl = owner.toString();
  const adminDb = new URL(container.getConnectionUri());
  adminDb.pathname = '/conversation';
  adminUrl = adminDb.toString();

  await runMigration();
  const seed = new Client({ connectionString: adminUrl });
  await seed.connect();
  await seed.query(SEED);
  await seed.end();

  db = new Client({ connectionString: ownerUrl });
  await db.connect();
  await db.query('SET ROLE app_user');
  await db.query("SELECT set_config('app.tenant_id', $1, false)", [A]);
}, 180_000);

afterAll(async () => {
  await db?.end();
  await container?.stop();
});

describe('bytes in the row', () => {
  it('takes a photo and a document up to 10 MB, with the name the file had', async () => {
    await insertFile('photo', 400_000, 'bearing.jpg');
    const doc = await insertFile('document', 10_485_760, 'Spindle manual.pdf');
    const row = await q('SELECT name, octet_length(content) AS n FROM file WHERE id = $1', [
      doc.rows[0].id,
    ]);
    expect(row.rows[0]).toEqual({ name: 'Spindle manual.pdf', n: 10_485_760 });
  });

  it('refuses a larger one, bytes on any other kind, and a logo above 256 KB as before', async () => {
    await expect(insertFile('document', 10_485_761)).rejects.toThrow(/file_content_kinds/);
    await expect(insertFile('pdf', 10)).rejects.toThrow(/file_content_kinds/);
    // 0080 (ADR 0105) lets a voice note keep its recording, up to 512 KB.
    await expect(insertFile('voice', 524_289)).rejects.toThrow(/file_content_kinds/);
    await expect(insertFile('logo', 262_145)).rejects.toThrow(/file_content_kinds/);
    await insertFile('logo', 262_144);
  });

  it('refuses a blank name and one longer than 120 characters', async () => {
    await expect(insertFile('photo', 1, '  ')).rejects.toThrow(/file_name_check/);
    await expect(insertFile('photo', 1, 'x'.repeat(121))).rejects.toThrow(/file_name_check/);
  });
});

describe('a direct conversation', () => {
  const other = '10000000-0000-0000-0000-0000000000e1';
  beforeAll(async () => {
    await q(
      "INSERT INTO person (id, tenant_id, name, team) VALUES ($1, :tenant, 'Second Person', 'maintenance')",
      [other],
    );
  });

  it('is one per pair of people', async () => {
    const key = directKey(P1, other);
    await q("INSERT INTO thread (tenant_id, kind, direct_key) VALUES (:tenant, 'direct', $1)", [
      key,
    ]);
    await expect(
      q("INSERT INTO thread (tenant_id, kind, direct_key) VALUES (:tenant, 'direct', $1)", [key]),
    ).rejects.toThrow(/thread_direct_unique/);
  });

  it('needs its key, and no other kind may carry one', async () => {
    await expect(
      q("INSERT INTO thread (tenant_id, kind) VALUES (:tenant, 'direct')"),
    ).rejects.toThrow(/thread_target/);
    await expect(
      q(
        "INSERT INTO thread (tenant_id, kind, title, direct_key) VALUES (:tenant, 'room', 'Stores', $1)",
        [directKey(other, P1)],
      ),
    ).rejects.toThrow(/thread_target/);
    await expect(
      q(
        "INSERT INTO thread (tenant_id, kind, direct_key) VALUES (:tenant, 'direct', 'two people')",
      ),
    ).rejects.toThrow(/thread_direct_key_check/);
    const [low, high] = [P1, other].sort() as [string, string];
    await expect(
      q("INSERT INTO thread (tenant_id, kind, direct_key) VALUES (:tenant, 'direct', $1)", [
        `${high}:${low}`,
      ]),
    ).rejects.toThrow(/thread_direct_key_check/);
  });
});

describe('erasing a person', () => {
  it('takes the name out of file names, whole words only', async () => {
    const admin = new Client({ connectionString: adminUrl });
    await admin.connect();
    try {
      const person = '10000000-0000-0000-0000-0000000000e2';
      await admin.query(
        `INSERT INTO person (id, tenant_id, name, short_name, team)
         VALUES ($1, $2, 'Testperson Leaver', 'Leaverbhai', 'maintenance')`,
        [person, A],
      );
      await admin.query(
        `INSERT INTO file (tenant_id, kind, s3_key, mime, bytes, sha256, name) VALUES
           ($1, 'document', 'db:thread/e-1', 'application/pdf', 1, 's', 'Leaverbhai leave form.pdf'),
           ($1, 'document', 'db:thread/e-2', 'application/pdf', 1, 's', 'Leaverbhais locker.pdf'),
           ($1, 'document', 'db:thread/e-3', 'application/pdf', 1, 's', $2)`,
        [A, `Leaverbhai ${'x'.repeat(109)}`],
      );
      await admin.query('BEGIN');
      await admin.query('SET LOCAL ROLE app_router');
      await admin.query('SELECT erase_person($1, $2, $3, $4, $5, $6)', [
        A,
        person,
        'REQ-60',
        'operator',
        'ab'.repeat(32),
        'cd'.repeat(32),
      ]);
      await admin.query('COMMIT');
      const names = await admin.query(
        "SELECT name FROM file WHERE s3_key LIKE 'db:thread/e-%' ORDER BY s3_key",
      );
      expect(names.rows.map((r) => r.name)).toEqual([
        'Former staff leave form.pdf',
        'Leaverbhais locker.pdf',
        `Former staff ${'x'.repeat(107)}`,
      ]);
      const rights = await admin.query(
        "SELECT has_function_privilege('app_user', 'person_erased_scrub_file_names()', 'EXECUTE') AS app_runs",
      );
      expect(rights.rows[0].app_runs).toBe(false);
    } finally {
      await admin.query('ROLLBACK').catch(() => undefined);
      await admin.end();
    }
  });
});

describe('the revert', () => {
  it('refuses while a direct conversation or stored bytes exist, then reverts and the runner re-applies it', async () => {
    await db.query('RESET ROLE');
    await expect(db.query(DOWN)).rejects.toThrow(/Revert stopped: .*direct conversation/);
    await db.query('ROLLBACK');
    const admin = new Client({ connectionString: adminUrl });
    await admin.connect();
    await admin.query("DELETE FROM thread WHERE kind = 'direct'");
    await expect(db.query(DOWN)).rejects.toThrow(/Revert stopped: .*shared file/);
    await db.query('ROLLBACK');
    await admin.query("DELETE FROM file WHERE content IS NOT NULL AND kind <> 'logo'");
    await admin.end();

    await db.query(DOWN);
    const gone = await db.query(
      `SELECT to_regprocedure('person_erased_scrub_file_names()') IS NULL
         AND to_regclass('public.thread_direct_unique') IS NULL
         AND NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public'
                         AND ((table_name = 'file' AND column_name = 'name')
                           OR (table_name = 'thread' AND column_name = 'direct_key')))
         AND EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'file_content_logo_only') AS gone`,
    );
    expect(gone.rows[0].gone).toBe(true);
    const forced = await db.query(
      "SELECT bool_and(relforcerowsecurity) AS forced FROM pg_class WHERE relname IN ('file', 'thread')",
    );
    expect(forced.rows[0].forced).toBe(true);

    const reapplied = await runMigration();
    expect(reapplied.stdout).toContain('applied 0060_conversation_files_direct.sql');
  });
});
