import type { Pool, PoolClient } from 'pg';

/**
 * How long one database statement and one idle open transaction may last on the pool that serves HTTP requests.
 * Background work (pg-boss handlers, the analytics engine, imports, retention, migrations, seeds and the
 * CLI tools) uses its own pool with no limit.
 */
export interface RequestDbLimits {
  /** `statement_timeout`: a statement running longer is cancelled (SQLSTATE 57014). */
  statementTimeoutMs: number;
  /** `idle_in_transaction_session_timeout`: a transaction left open and idle this long is ended, freeing its locks. */
  idleInTransactionMs: number;
}

/**
 * 30 s: every request statement is a read or write of one plant's rows (SPEC: screens in under 2 s, `/state` under
 * 300 ms, figures 300 ms p95), so 30 s is about 100 times the slowest target and still frees a connection long before
 * a person gives up on a screen. 60 s idle in a transaction: request code awaits nothing slow inside `withTenant`
 * (outside calls such as push and Claude run in jobs), so a transaction idle that long is stuck.
 */
export const REQUEST_DB_LIMITS: RequestDbLimits = {
  statementTimeoutMs: 30_000,
  idleInTransactionMs: 60_000,
};

/** SQLSTATEs the limits raise: 57014 a cancelled statement, 25P03 an idle transaction ended by the server. */
const LIMIT_CODES = new Set(['57014', '25P03']);

export function isDbLimitError(error: unknown): error is Error & { code: string } {
  const code = (error as { code?: unknown } | null)?.code;
  return typeof code === 'string' && LIMIT_CODES.has(code);
}

/** One JSON line with the SQLSTATE only: never the statement, its values or anyone's details. */
function logClientError(error: Error & { code?: string }): void {
  console.error(
    JSON.stringify({
      level: 40,
      time: Date.now(),
      event: 'db_request_connection_error',
      code: error.code ?? null,
    }),
  );
}

/**
 * Applies the request limits to every connection this pool opens. They go in as pg's own `statement_timeout` and
 * `idle_in_transaction_session_timeout` connection settings (sent at connect, no extra round trip), so they cover
 * `withTenant` transactions and plain `pool.query` calls alike. pg-pool builds each client from `pool.options`, so
 * this must run before the pool's first connection; `createPool` stays untouched. A setting of the same name in the
 * connection string would win over these (pg reads the URL last); DATABASE_URL carries none.
 *
 * Also listens for errors on each client: when the server ends an idle transaction (25P03) while the client is
 * checked out, pg emits 'error' on the client, and pg-pool listens only while it is idle; with no listener the
 * process would crash. The client is then unqueryable, and pg-pool drops it on release. The listener is attached only
 * while a client is checked out, so an idle drop is logged once, by the pool's own listener (`createPool`).
 */
export function limitRequestPool(
  pool: Pool,
  limits: RequestDbLimits = REQUEST_DB_LIMITS,
  onClientError: (error: Error & { code?: string }) => void = logClientError,
): Pool {
  const statement = Math.trunc(limits.statementTimeoutMs);
  const idle = Math.trunc(limits.idleInTransactionMs);
  if (!(statement > 0) || !(idle > 0)) throw new Error('limitRequestPool: limits must be positive');
  if (pool.totalCount > 0) throw new Error('limitRequestPool: call it before the pool connects');
  pool.options.statement_timeout = statement;
  pool.options.idle_in_transaction_session_timeout = idle;
  pool.on('acquire', (client: PoolClient) => {
    client.on('error', onClientError);
  });
  pool.on('release', (_error: Error | undefined, client: PoolClient) => {
    client.removeListener('error', onClientError);
  });
  return pool;
}
