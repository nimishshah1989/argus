import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createPool } from '../src/kernel/index.js';
import { startTestDb, tolerateShutdown, type TestDb } from './harness.js';

let db: TestDb;
let endTolerance: () => void;

beforeAll(async () => {
  db = await startTestDb();
  endTolerance = tolerateShutdown(db.admin);
}, 120_000);

afterAll(async () => {
  endTolerance();
  await db.stop();
});

// Without a listener on the pool, the database dropping an idle connection (restart, failover, maintenance) was an
// uncaught 'error' event and the whole server exited (reproduced 13 Dec 2026 against Postgres 16).
describe('the app pool', () => {
  it('survives the database dropping an idle connection and serves the next query', async () => {
    const errors: Error[] = [];
    const pool = createPool(db.container.getConnectionUri(), (error) => errors.push(error));
    try {
      const client = await pool.connect();
      const pid = (await client.query('SELECT pg_backend_pid() AS pid')).rows[0].pid as number;
      client.release();
      await db.admin.query('SELECT pg_terminate_backend($1)', [pid]);
      await expect.poll(() => errors.length, { timeout: 5000 }).toBe(1);
      expect((errors[0] as Error & { code?: string }).code).toBe('57P01');
      const after = await pool.query('SELECT 1 AS one');
      expect(after.rows[0].one).toBe(1);
    } finally {
      await pool.end();
    }
  });

  it('is configured with a bounded connection timeout and early TCP keepalive', () => {
    const pool = createPool('postgres://nobody@127.0.0.1:1/none', () => undefined);
    const options = pool.options as {
      connectionTimeoutMillis?: number;
      keepAlive?: boolean;
      keepAliveInitialDelayMillis?: number;
    };
    expect(options.connectionTimeoutMillis).toBeGreaterThan(0);
    expect(options.keepAlive).toBe(true);
    expect(options.keepAliveInitialDelayMillis).toBeGreaterThan(0);
    return pool.end();
  });
});
