import { randomUUID } from 'node:crypto';
import { Pool } from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildApp } from '../src/app.js';
import { createPool, limitRequestPool, loggerOptions, withTenant } from '../src/kernel/index.js';
import { APP_API_PASSWORD, startTestDb, tolerateShutdown, type TestDb } from './harness.js';

// ADR 0071: HTTP requests use a pool with statement and idle-transaction limits; background work keeps an unlimited one.
const LIMITS = { statementTimeoutMs: 300, idleInTransactionMs: 400 };

let db: TestDb;
let requestPool: Pool;
let app: Awaited<ReturnType<typeof buildApp>>;
const logLines: string[] = [];
const clientErrors: Array<string | undefined> = [];
let endRequestPool: () => void;

beforeAll(async () => {
  db = await startTestDb();
  const target = `${db.container.getHost()}:${db.container.getPort()}/${db.container.getDatabase()}`;
  requestPool = new Pool({
    connectionString: `postgresql://app_api:${APP_API_PASSWORD}@${target}`,
    max: 2,
  });
  endRequestPool = tolerateShutdown(requestPool);
  limitRequestPool(requestPool, LIMITS, (error) => clientErrors.push(error.code));
  app = await buildApp({
    pool: requestPool,
    logger: loggerOptions({ write: (line) => logLines.push(line) }),
    rateLimitMax: 100000,
  });
}, 120_000);

afterAll(async () => {
  await app?.close();
  endRequestPool?.();
  await requestPool?.end();
  await db?.stop();
});

describe('database limits on the request pool (ADR 0071)', () => {
  it('a request whose query passes the limit is cancelled and answers 503 in the error shape, logged without the statement', async () => {
    // Another session holds the tenant table, so the brand lookup waits: a runaway statement in a real route.
    const holder = await db.admin.connect();
    try {
      await holder.query('BEGIN');
      await holder.query('LOCK TABLE tenant IN ACCESS EXCLUSIVE MODE');
      const started = Date.now();
      const res = await app.inject({
        method: 'GET',
        url: '/api/v1/brand',
        headers: { host: 'acme.example.test' },
      });
      const took = Date.now() - started;
      expect(res.statusCode).toBe(503);
      expect(res.json()).toEqual({
        error: { code: 'internal', message: 'The database took too long. Try again' },
      });
      expect(took).toBeLessThan(5_000);
    } finally {
      await holder.query('ROLLBACK');
      holder.release();
    }
    const line = logLines.map((l) => JSON.parse(l)).find((l) => l.event === 'db_limit');
    expect(line).toMatchObject({ code: '57014', method: 'GET', route: '/api/v1/brand' });
    expect(JSON.stringify(line)).not.toMatch(/tenant_by_slug|acme/);
    // The connection survives a cancelled statement: the same route answers once the lock is gone.
    const after = await app.inject({
      method: 'GET',
      url: '/api/v1/brand',
      headers: { host: 'acme.example.test' },
    });
    expect(after.statusCode).toBe(404);
  });

  it('cancels a pg_sleep past the limit inside withTenant and in a plain pool query', async () => {
    const tenant = randomUUID();
    await expect(
      withTenant(requestPool, tenant, (tx) => tx.query('SELECT pg_sleep(2)')),
    ).rejects.toMatchObject({ code: '57014' });
    await expect(requestPool.query('SELECT pg_sleep(2)')).rejects.toMatchObject({
      code: '57014',
    });
    const quick = await requestPool.query('SELECT pg_sleep(0.05), 1 AS ok');
    expect(quick.rows[0].ok).toBe(1);
  });

  it('ends a transaction left idle past the limit without crashing, and the pool keeps serving', async () => {
    await expect(
      withTenant(requestPool, randomUUID(), async (tx) => {
        await tx.query('SELECT 1');
        await new Promise((resolve) => setTimeout(resolve, LIMITS.idleInTransactionMs * 3));
        await tx.query('SELECT 1');
      }),
    ).rejects.toThrow();
    expect(clientErrors).toContain('25P03');
    const res = await requestPool.query('SELECT 1 AS ok');
    expect(res.rows[0].ok).toBe(1);
  });

  it('background work on the job pool is not limited', async () => {
    // index.ts builds the job pool with plain createPool(url); this is that same construction.
    const jobPool = createPool(db.container.getConnectionUri(), () => undefined);
    try {
      const settings = await jobPool.query(
        "SELECT current_setting('statement_timeout') AS s, current_setting('idle_in_transaction_session_timeout') AS i",
      );
      expect(settings.rows[0]).toEqual({ s: '0', i: '0' });
      const slept = await jobPool.query('SELECT pg_sleep(1), 1 AS ok');
      expect(slept.rows[0].ok).toBe(1);
    } finally {
      await jobPool.end();
    }
    const limited = await requestPool.query("SELECT current_setting('statement_timeout') AS s");
    expect(limited.rows[0].s).toBe('300ms');
  });
});
