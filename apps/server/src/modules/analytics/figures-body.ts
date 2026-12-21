import { createHash } from 'node:crypto';
import type { FastifyReply, FastifyRequest } from 'fastify';
import type { PoolClient } from 'pg';
import { dataStamp, keptVersion, servedKey } from './served.js';

type Db = Pick<PoolClient, 'query'>;

/** A figures reply as it goes on the wire, and the tag a browser sends back to ask whether it changed. */
export interface FiguresBody {
  text: string;
  etag: string;
}

/** Which reply: the kept run's key, the reader's money right and the names the codes were swapped for. */
export interface BodyKey {
  tenantId: string;
  asOf: string;
  years?: string;
  money: boolean;
  names: ReadonlyMap<string, string>;
  /** The part of the reply (ADR 0262); absent for the whole reply. */
  part?: string;
}

/**
 * The few figures replies this process last wrote, keyed by the kept run's id, the reader's money right and the
 * names put in. A kept run is megabytes on a plant with years of history (Cosmos: about 7.5 MB), and every read
 * used to load it from the database, swap names into every string and write it out again: about 0.4 s of one
 * CPU a read, twice for each analytics page (today and the day its change is against) and again on each open
 * screen's refresh. The run behind an id never changes (a new run gets a new id), so its reply is written once.
 */
const MAX_KEPT = 8;
const kept = new Map<string, FiguresBody & { stamp: string }>();

const hashOf = (text: string): string => createHash('sha1').update(text).digest('base64url');

/** The names part of the key: a renamed or erased person changes it, so their name is never served stale. */
const namesPart = (names: ReadonlyMap<string, string>): string =>
  hashOf(JSON.stringify([...names].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))));

const keyOf = (key: BodyKey, version: string): string =>
  [
    key.tenantId,
    servedKey(key.years),
    key.asOf,
    version,
    key.money ? 'm' : '-',
    namesPart(key.names),
    key.part ?? '*',
  ].join('|');

const STAMP_SQL = `SELECT run_id::text AS version, value->>'stamp' AS stamp FROM kpi_snapshot
  WHERE tenant_id = $1 AND profile = 'served' AND key = $3
    AND subject_kind = 'plant' AND as_of = $2::date`;

function remember(key: string, body: FiguresBody & { stamp: string }): void {
  kept.delete(key);
  kept.set(key, body);
  while (kept.size > MAX_KEPT) kept.delete(kept.keys().next().value as string);
}

/**
 * The figures reply for a read. When this process already wrote the reply for the kept run the read would serve, it
 * goes out as it is, after the same freshness check `servedRun` makes (a moved data stamp still queues a warm job).
 * Otherwise `build` runs (it serves the kept run, or computes it on a cold miss, and shapes the reply) and its text is
 * kept under the run's id. `onStale` is the caller's warm request.
 */
export async function servedFiguresBody(
  tx: Db,
  key: BodyKey,
  build: () => Promise<unknown>,
  onStale: (tenantId: string, asOf: string, years?: string) => void | Promise<void>,
): Promise<FiguresBody> {
  const version = await keptVersion(tx, key);
  const hit = version === null ? undefined : kept.get(keyOf(key, version));
  if (hit) {
    if (hit.stamp !== (await dataStamp(tx, key.tenantId)))
      await onStale(key.tenantId, key.asOf, key.years);
    remember(keyOf(key, version as string), hit);
    return hit;
  }
  const text = JSON.stringify(await build());
  const row = (await tx.query(STAMP_SQL, [key.tenantId, key.asOf, servedKey(key.years)]))
    .rows[0] as { version: string; stamp: string | null } | undefined;
  // Kept only when the run read before the build is still the kept one: a warm job that saved a newer run meanwhile,
  // or a cold miss that computed one, must not have this text filed under the newer run's id.
  if (!row || version === null || row.version !== version)
    return { text, etag: `W/"${hashOf(text)}"` };
  const cacheKey = keyOf(key, row.version);
  const body = { text, etag: `W/"${hashOf(cacheKey)}"`, stamp: row.stamp ?? '' };
  remember(cacheKey, body);
  return body;
}

/** Test helper: forget every kept reply. */
export function forgetFiguresBodies(): void {
  kept.clear();
}

/**
 * The reply with its tag. A browser that already holds this exact reply asks with `If-None-Match` and gets a 304
 * with no body: the 30-second refresh of an open screen, and a page opened again, then cost a header, not megabytes.
 * `no-cache` makes the browser ask every time, so a changed run is never missed; `private` keeps shared caches out.
 */
export function sendFigures(request: FastifyRequest, reply: FastifyReply, body: FiguresBody): void {
  reply.header('etag', body.etag).header('cache-control', 'private, no-cache');
  if (request.headers['if-none-match'] === body.etag) {
    reply.code(304).send();
    return;
  }
  reply.type('application/json; charset=utf-8').send(body.text);
}
