import { Pool } from 'pg';

/** Where a pool reports a connection it lost while idle. */
export type PoolErrorSink = (error: Error) => void;

/** One JSON line at warn level, so CloudWatch can read it; a lost idle connection is recovered, not an alarm. */
const logPoolError: PoolErrorSink = (error) => {
  const code = (error as { code?: string }).code ?? null;
  console.error(
    JSON.stringify({
      level: 40,
      time: Date.now(),
      msg: 'database connection lost while idle',
      code,
      error: error.message,
    }),
  );
};

/**
 * The app's connection pool. An idle connection that the database drops (a restart, a failover, maintenance, a network
 * blip) makes the pool emit 'error'; with no listener Node treats that as an uncaught exception and the whole server
 * exits. The listener keeps the server up: the pool discards that connection and opens a new one on the next query.
 * A connection attempt gives up after 10 s instead of waiting forever, so a request answers 500 rather than hanging
 * while the database is unreachable. TCP keepalive stops a quiet connection being cut silently by the network.
 */
export function createPool(url: string, onError: PoolErrorSink = logPoolError): Pool {
  const pool = new Pool({
    connectionString: url,
    max: 10,
    connectionTimeoutMillis: 10_000,
    keepAlive: true,
    // Without this the first probe waits for the OS default (2 hours on Linux).
    keepAliveInitialDelayMillis: 30_000,
  });
  pool.on('error', onError);
  return pool;
}
