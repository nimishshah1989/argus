import type { FastifyReply } from 'fastify';
import type { Pool } from 'pg';
import { accessChangesQuerySchema, apiError, isUuid, type AccessChange } from '@uptimo/shared';
import { fieldProblem, withTenant, type AuthContext } from '../../kernel/index.js';
import { audit, type AuditPageRow } from '../ops/index.js';
import { loginNames } from './repo/people.js';
import { tenantInfo } from './repo.js';

/** The access map's change log (ADR 0130): the audit lines about roles, read as what was granted and removed. */

const ENTITY = 'access_role';

interface Snapshot {
  roleKey?: string;
  name?: string | null;
  capabilities?: string[];
}

const snapshotOf = (value: unknown): Snapshot => (value ?? {}) as Snapshot;
const capabilityDiff = (before: Snapshot, after: Snapshot) => ({
  was: before.capabilities ?? [],
  now: after.capabilities ?? [],
});

function changeOf(row: AuditPageRow, names: Map<string, string>): AccessChange {
  const before = snapshotOf(row.before);
  const after = snapshotOf(row.after);
  const { was, now } = capabilityDiff(before, after);
  const renamed = Boolean(row.before && row.after) && before.name !== after.name;
  return {
    id: row.id,
    at: row.at.toISOString(),
    action: row.action as AccessChange['action'],
    roleKey: after.roleKey ?? before.roleKey ?? '',
    roleName: after.name ?? before.name ?? null,
    by: names.get(row.loginId ?? '') ?? null,
    granted: now.filter((key) => !was.includes(key)),
    removed: was.filter((key) => !now.includes(key)),
    renamedFrom: renamed ? (before.name ?? null) : null,
  };
}

const encodeCursor = (at: string, id: string): string =>
  Buffer.from(`${at}|${id}`, 'utf8').toString('base64url');

/** What `at::text` looks like; `Date.parse` alone lets through strings Postgres then refuses with a 500. */
const TIMESTAMP = /^\d{4}-\d{2}-\d{2}[ T]\d{2}:\d{2}:\d{2}(\.\d+)?([+-]\d{2}(:?\d{2})?|Z)?$/;

function decodeCursor(cursor: string | undefined): { at: string; id: string } | null | undefined {
  if (!cursor) return null;
  const [at = '', id = ''] = Buffer.from(cursor, 'base64url').toString('utf8').split('|');
  return isUuid(id) && TIMESTAMP.test(at) && !Number.isNaN(Date.parse(at)) ? { at, id } : undefined;
}

export async function accessChanges(
  pool: Pool,
  ctx: AuthContext,
  query: unknown,
  reply: FastifyReply,
) {
  const parsed = accessChangesQuerySchema.safeParse(query);
  if (!parsed.success) {
    const { status, body } = fieldProblem(parsed.error);
    return reply.code(status).send(body);
  }
  const cursor = decodeCursor(parsed.data.cursor);
  if (cursor === undefined)
    return reply.code(422).send(apiError('validation', 'Invalid cursor', 'cursor'));
  const { limit } = parsed.data;
  const { tenantId } = ctx;
  const { rows, names } = await withTenant(pool, tenantId, async (tx) => {
    const { time_zone: timeZone } = await tenantInfo(tx, tenantId);
    const found = await audit.page(tx, {
      tenantId,
      area: ENTITY,
      loginIds: [],
      timeZone,
      cursor,
      limit,
    });
    const named = found.flatMap((row) => (row.loginId ? [row.loginId] : []));
    return { rows: found, names: await loginNames(tx, [...new Set(named)]) };
  });
  const page = rows.slice(0, limit);
  const last = page[page.length - 1];
  return reply.send({
    items: page.map((row) => changeOf(row, names)),
    nextCursor: rows.length > limit && last ? encodeCursor(last.atKey, last.id) : null,
  });
}
