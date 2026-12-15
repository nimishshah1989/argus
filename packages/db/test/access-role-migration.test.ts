import { readFileSync } from 'node:fs';
import type { StartedPostgreSqlContainer } from '@testcontainers/postgresql';
import type { Client } from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { startMigratedDb } from './migrated.js';

/** Migration 0065 (ADR 0130): what the database itself refuses about roles, and that the revert leaves nothing. */

const A = '10000000-0000-0000-0000-000000000001';
const B = '20000000-0000-0000-0000-000000000001';
const ROLE_A = '10000000-0000-0000-0000-000000000028';
const ROLE_B = '20000000-0000-0000-0000-000000000028';
const sql = (path: string) =>
  readFileSync(new URL(`../migrations/${path}`, import.meta.url), 'utf8');

let container: StartedPostgreSqlContainer;
let db: Client;

const login = (tenant: string, username: string, role: string, accessRole: string | null) =>
  db.query(
    "INSERT INTO login (tenant_id, username, password_hash, role, shared, access_role_id) VALUES ($1, $2, 'x', $3, true, $4)",
    [tenant, username, role, accessRole],
  );

beforeAll(async () => {
  ({ container, client: db } = await startMigratedDb());
}, 120_000);

afterAll(async () => {
  await db.end();
  await container.stop();
});

describe('migration 0065: access_role', () => {
  it('lets a login hold a role of its own plant whose base is its role, and nothing else', async () => {
    await login(A, 'store-phone', 'technician', ROLE_A);
    await expect(login(A, 'wrong-base', 'supervisor', ROLE_A)).rejects.toThrow(/base/);
    await expect(login(B, 'other-plant', 'technician', ROLE_A)).rejects.toThrow();
    await login(B, 'own-plant', 'technician', ROLE_B);
  });

  it('keeps a role that a login holds, and its base', async () => {
    await expect(db.query('DELETE FROM access_role WHERE id = $1', [ROLE_A])).rejects.toThrow();
    await expect(
      db.query("UPDATE access_role SET base = 'head' WHERE id = $1", [ROLE_A]),
    ).rejects.toThrow(/in use/);
    await expect(
      db.query("UPDATE login SET role = 'head' WHERE username = 'store-phone'"),
    ).rejects.toThrow(/base/);
  });

  it('refuses a plant-made role under a built-in key, and a built-in version under another key', async () => {
    const insert = (key: string, base: string, system: boolean) =>
      db.query(
        'INSERT INTO access_role (tenant_id, key, name, base, system) VALUES ($1, $2, $2, $3, $4)',
        [A, key, base, system],
      );
    await expect(insert('admin', 'admin', false)).rejects.toThrow(/access_role_custom_key_check/);
    await expect(insert('chief', 'admin', true)).rejects.toThrow(/access_role_system_check/);
    await expect(insert('Bad Key', 'admin', false)).rejects.toThrow(/access_role_key_check/);
    await insert('head', 'head', true);
  });

  it('hides another plant’s roles from the app role', async () => {
    await db.query('BEGIN');
    try {
      await db.query('SET LOCAL ROLE app_user');
      await db.query("SELECT set_config('app.tenant_id', $1, true)", [B]);
      const rows = await db.query('SELECT tenant_id FROM access_role');
      expect(rows.rows.map((row) => row.tenant_id)).toEqual([B]);
    } finally {
      await db.query('ROLLBACK');
    }
  });

  it('reverts cleanly: the table, the column, the triggers and their functions are gone', async () => {
    await db.query(sql('down/0065_access_role.down.sql'));
    const left = await db.query(
      `SELECT to_regclass('public.access_role') IS NULL
         AND to_regprocedure('login_check_access_role()') IS NULL
         AND to_regprocedure('access_role_check_base()') IS NULL
         AND NOT EXISTS (SELECT 1 FROM information_schema.columns
                         WHERE table_name = 'login' AND column_name = 'access_role_id') AS clean`,
    );
    expect(left.rows[0].clean).toBe(true);
    // and it goes on again
    await db.query(sql('0065_access_role.sql'));
  });
});
