import type { FastifyInstance, FastifyRequest } from 'fastify';
import type { PoolClient } from 'pg';
import { addedGatedRights, GATED_ANALYTICS_CAPABILITIES } from '@uptimo/shared';
import { addApprovalGate, type AuthContext, type GatedChange } from '../../kernel/index.js';
import { accessRoleByKey, customRoleById, loginAccessOf } from './repo/access.js';
import { grantsOf } from './service.js';

type Db = Pick<PoolClient, 'query'>;

const ANALYTICS = new Set(GATED_ANALYTICS_CAPABILITIES);

/** "adds Analytics", "adds Settings", or both, for the rights a change adds. */
export function addsWords(added: readonly string[]): string {
  const areas = [
    added.some((cap) => ANALYTICS.has(cap)) ? 'Analytics' : null,
    added.some((cap) => !ANALYTICS.has(cap)) ? 'Settings' : null,
  ].filter(Boolean);
  return `adds ${areas.join(' and ')}`;
}

/** The rights a login on this role (and plant-made role, when it names one) would hold. */
async function grantsFor(
  tx: Db,
  tenantId: string,
  role: string,
  accessRoleId: string | null | undefined,
): Promise<readonly string[]> {
  if (accessRoleId) {
    const made = await customRoleById(tx, tenantId, accessRoleId);
    return made ? grantsOf({ role: made.base, capabilities: made.capabilities }) : [];
  }
  const own = await accessRoleByKey(tx, tenantId, role);
  return grantsOf({ role, capabilities: own?.system ? own.capabilities : null });
}

type LoginBody = { role?: string; accessRoleId?: string | null; username?: string };

/** The role a body puts a login on, or null when it leaves the role as it is. */
function changedRole(body: LoginBody, now: { role: string } | undefined): string | null {
  const roleChanges = body.role !== undefined || body.accessRoleId !== undefined;
  if (now && !roleChanges) return null;
  return body.role ?? now?.role ?? null;
}

/** The login's rights now (none for a new or switched-off login) and what the body would leave it with. */
async function loginRights(
  tx: Db,
  tenantId: string,
  input: { id: string | undefined; body: LoginBody },
): Promise<{ username: string; before: readonly string[]; after: readonly string[] } | null> {
  const { id, body } = input;
  const now = id ? await loginAccessOf(tx, id) : undefined;
  const role = changedRole(body, now);
  if ((id && !now) || !role) return null;
  const before = now && !now.disabled_at ? grantsOf(now) : [];
  const after = await grantsFor(tx, tenantId, role, body.accessRoleId);
  const username = now?.username ?? body.username ?? '';
  return { username, before, after };
}

async function loginCheck(
  tx: Db,
  request: FastifyRequest,
  auth: AuthContext,
): Promise<GatedChange | null> {
  if (!auth.grants.includes('people.manage')) return null;
  const rights = await loginRights(tx, auth.tenantId, {
    id: (request.params as { id?: string }).id,
    body: (request.body ?? {}) as LoginBody,
  });
  if (!rights) return null;
  const added = addedGatedRights(rights.before, rights.after);
  return added.length ? { subject: rights.username, detail: addsWords(added) } : null;
}

async function roleCheck(
  tx: Db,
  request: FastifyRequest,
  auth: AuthContext,
  read: (
    tx: Db,
    key: string,
  ) => Promise<
    { capabilities: string[]; logins: number; name: string | null; key: string } | undefined
  >,
): Promise<GatedChange | null> {
  if (!auth.grants.includes('people.access_map')) return null;
  const key = (request.params as { key: string }).key;
  const caps = (request.body as { capabilities?: string[] } | null)?.capabilities;
  const role = await read(tx, key);
  if (!role || !caps || role.logins === 0) return null;
  const added = addedGatedRights(role.capabilities, caps);
  if (added.length === 0) return null;
  const who = role.logins === 1 ? '1 login' : `${role.logins} logins`;
  return { subject: role.name ?? role.key, detail: `${addsWords(added)} for ${who}` };
}

/**
 * "Give someone Settings or Analytics access" (S87, ADR 0349): a login put on a role that holds more of those rights,
 * a new login that holds any, or a role in use that is given more of them. Taking rights away never waits.
 */
export function registerAccessGates(
  app: FastifyInstance,
  readRole: (
    tx: Db,
    tenantId: string,
    key: string,
  ) => Promise<
    { capabilities: string[]; logins: number; name: string | null; key: string } | undefined
  >,
): void {
  for (const [method, url] of [
    ['POST', '/api/v1/logins'],
    ['PUT', '/api/v1/logins/:id'],
  ] as const)
    addApprovalGate(app, { kind: 'access', method, url, check: loginCheck });
  addApprovalGate(app, {
    kind: 'access',
    method: 'PUT',
    url: '/api/v1/access/roles/:key',
    check: (tx, request, auth) =>
      roleCheck(tx, request, auth, (db, key) => readRole(db, auth.tenantId, key)),
  });
}
