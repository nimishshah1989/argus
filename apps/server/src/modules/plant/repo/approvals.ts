import type { PoolClient } from 'pg';
import { APPROVAL_KINDS, type ApprovalKind, type ApprovalStatus } from '@uptimo/shared';

type Db = Pick<PoolClient, 'query'>;

/** The one `setting` row that holds which approvals are on (ADR 0349). Missing = all off. */
export const SWITCHES_KEY = 'approvals';
/** Each change that waits, or waited, is one `setting` row under this prefix, like `nudge:` and `focus:` rows. */
export const CHANGE_PREFIX = 'approval:';

/** Who made a change, as they were when they made it: enough to make it later as them. */
export interface Maker {
  loginId: string;
  username: string;
  name: string;
  role: string;
  personId: string | null;
}

export interface Decider {
  loginId: string;
  name: string;
}

/** A waiting change as it is kept: the request to make again, and what it is about in the plant's words. */
export interface StoredChange {
  kind: ApprovalKind;
  status: ApprovalStatus;
  method: string;
  /** The request's own address (ids filled in) and the route it matched. */
  url: string;
  route: string;
  body: unknown;
  subject: string;
  detail: string;
  maker: Maker;
  madeAt: string;
  decidedBy: Decider | null;
  decidedAt: string | null;
  note: string | null;
  problem: string | null;
}

export interface ChangeRow {
  id: string;
  value: StoredChange;
}

export async function readSwitches(tx: Db): Promise<ApprovalKind[]> {
  const row = (await tx.query('SELECT value FROM setting WHERE key = $1', [SWITCHES_KEY])).rows[0];
  const on = (row?.value as { on?: unknown } | undefined)?.on;
  return Array.isArray(on) ? APPROVAL_KINDS.filter((kind) => (on as unknown[]).includes(kind)) : [];
}

export async function writeSwitches(
  tx: Db,
  tenantId: string,
  on: readonly ApprovalKind[],
): Promise<void> {
  await tx.query(
    `INSERT INTO setting (tenant_id, key, value) VALUES ($1, $2, $3::jsonb)
     ON CONFLICT (tenant_id, key) DO UPDATE SET value = EXCLUDED.value, updated_at = now()`,
    [tenantId, SWITCHES_KEY, JSON.stringify({ on })],
  );
}

/** Every change still waiting, and those decided in the last `days` days, newest first. */
export async function readChanges(tx: Db, days: number): Promise<ChangeRow[]> {
  return (
    await tx.query(
      `SELECT key, value FROM setting
        WHERE key LIKE 'approval:%'
          AND (value->>'status' = 'waiting' OR updated_at > now() - make_interval(days => $1))
        ORDER BY value->>'madeAt' DESC
        LIMIT 200`,
      [days],
    )
  ).rows.map((row: { key: string; value: StoredChange }) => ({
    id: row.key.slice(CHANGE_PREFIX.length),
    value: row.value,
  }));
}

/** One change, locked for the decision about it. */
export async function lockChange(tx: Db, id: string): Promise<ChangeRow | undefined> {
  const row = (
    await tx.query('SELECT value FROM setting WHERE key = $1 FOR UPDATE', [CHANGE_PREFIX + id])
  ).rows[0];
  return row ? { id, value: row.value as StoredChange } : undefined;
}

/** The same request from the same person, still waiting: asking twice keeps one. */
export async function sameWaiting(
  tx: Db,
  change: Pick<StoredChange, 'method' | 'url' | 'body'> & { loginId: string },
): Promise<string | undefined> {
  const row = (
    await tx.query(
      `SELECT key FROM setting
        WHERE key LIKE 'approval:%' AND value->>'status' = 'waiting'
          AND value->>'method' = $1 AND value->>'url' = $2 AND value->'body' = $3::jsonb
          AND value->'maker'->>'loginId' = $4
        LIMIT 1`,
      [change.method, change.url, JSON.stringify(change.body ?? null), change.loginId],
    )
  ).rows[0];
  return row ? (row.key as string).slice(CHANGE_PREFIX.length) : undefined;
}

export async function insertChange(
  tx: Db,
  tenantId: string,
  id: string,
  change: StoredChange,
): Promise<void> {
  await tx.query('INSERT INTO setting (tenant_id, key, value) VALUES ($1, $2, $3::jsonb)', [
    tenantId,
    CHANGE_PREFIX + id,
    JSON.stringify(change),
  ]);
}

export async function saveChange(tx: Db, id: string, change: StoredChange): Promise<void> {
  await tx.query('UPDATE setting SET value = $2::jsonb, updated_at = now() WHERE key = $1', [
    CHANGE_PREFIX + id,
    JSON.stringify(change),
  ]);
}
