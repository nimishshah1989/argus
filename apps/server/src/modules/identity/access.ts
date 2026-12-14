import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import type { Pool, PoolClient } from 'pg';
import {
  ACCESS_MODULES,
  ADMIN_FLOOR,
  CAPABILITIES,
  DEFAULT_GRANTS,
  canManageAccess,
  capabilitiesOf,
  cleanGrants,
  isCapability,
  type ActorContext,
  type Role,
} from '@uptimo/domain';
import {
  LOGIN_ROLES,
  accessChangesQuerySchema,
  accessRoleCreateSchema,
  accessRolePatchSchema,
  apiError,
  isUuid,
  type AccessChange,
  type AccessMap,
  type AccessRole,
} from '@uptimo/shared';
import {
  fieldProblem,
  refuse,
  withTenant,
  type AuthContext,
  type Refusal,
} from '../../kernel/index.js';
import { audit, type AuditPageRow } from '../ops/index.js';
import {
  accessRoleByKey,
  deleteAccessRole,
  insertAccessRole,
  keyTaken,
  listAccessRoles,
  lockAccessWrites,
  loginCounts,
  loginsHolding,
  nameTaken,
  updateAccessRole,
  type AccessRoleRow,
} from './repo/access.js';
import { loginNames } from './repo/people.js';
import { tenantInfo } from './repo.js';
import { refuseSupport, requireAuth } from './service.js';

/**
 * The access map (ADR 0130): the plant's admin, on a personal login, decides which role holds which capability.
 * Built-in roles are always listed and can be changed and reset, never removed; a plant-made role works like the
 * built-in role it names as its base. Every change is one audit line with what was granted and what was removed.
 * Our own support staff can use none of these routes.
 */

const ENTITY = 'access_role';
const isBuiltIn = (key: string): key is Role => (LOGIN_ROLES as readonly string[]).includes(key);

const builtIn = (key: Role, row: AccessRoleRow | undefined, logins: number): AccessRole => ({
  key,
  id: null,
  name: null,
  base: key,
  system: true,
  changed: row !== undefined,
  capabilities: row ? cleanGrants(row.capabilities) : [...DEFAULT_GRANTS[key]],
  logins,
});

const custom = (row: AccessRoleRow, logins: number): AccessRole => ({
  key: row.key,
  id: row.id,
  name: row.name,
  base: row.base as Role,
  system: false,
  changed: false,
  capabilities: cleanGrants(row.capabilities),
  logins,
});

/** Every role of the plant: the seven built-in ones first, in their own order, then the plant's own by name. */
export async function readRoles(tx: PoolClient, tenantId: string): Promise<AccessRole[]> {
  const rows = await listAccessRoles(tx, tenantId);
  const counts = await loginCounts(tx, tenantId);
  const system = new Map(rows.filter((row) => row.system).map((row) => [row.key, row]));
  const made = rows.filter((row) => !row.system);
  // a login on a plant-made role is counted under that role, not under its base
  return [
    ...LOGIN_ROLES.map((key) => builtIn(key, system.get(key), counts.get(key) ?? 0)),
    ...made.map((row) => custom(row, counts.get(row.id) ?? 0)),
  ];
}

async function readRole(tx: PoolClient, tenantId: string, key: string) {
  return (await readRoles(tx, tenantId)).find((role) => role.key === key);
}

/** A role by key or by a plant-made role's row id, as the view-as header may name it. */
export async function findRole(pool: Pool, tenantId: string, wanted: string) {
  return withTenant(pool, tenantId, async (tx) =>
    (await readRoles(tx, tenantId)).find((role) => role.key === wanted || role.id === wanted),
  );
}

const MODULES: AccessMap['modules'] = ACCESS_MODULES.map((id) => ({
  id,
  capabilities: capabilitiesOf(id).map((key) => ({ key, level: CAPABILITIES[key].level })),
}));

/** The plant's own admin on a personal login, or null after answering 401 or 403. */
async function manager(pool: Pool, request: FastifyRequest, reply: FastifyReply) {
  const ctx = await requireAuth(pool, request, reply);
  if (!ctx || refuseSupport(ctx, reply)) return null;
  const { loginId, personId, shared, grants } = ctx;
  const role = ctx.role as ActorContext['role'];
  if (canManageAccess({ role, loginId, personId, shared, grants })) return ctx;
  reply.code(403).send(apiError('forbidden', 'You do not have permission for this action'));
  return null;
}

const send = (reply: FastifyReply, refusal: Refusal) =>
  reply.code(refusal.status).send(refusal.body);
const unknownRole = () => refuse(404, 'not_found', 'Unknown role', 'key');

/** A capability the product does not know is a mistake in the request, never silently dropped. */
function unknownCapability(keys: readonly string[]): Refusal | null {
  const bad = keys.find((key) => !isCapability(key));
  return bad ? refuse(422, 'validation', `Unknown capability: ${bad}`, 'capabilities') : null;
}

/** The admin role keeps the access map and the logins, so a plant cannot lock itself out. */
function belowAdminFloor(base: string, system: boolean, keys: readonly string[]): Refusal | null {
  if (!system || base !== 'admin') return null;
  const missing = ADMIN_FLOOR.find((key) => !keys.includes(key));
  return missing
    ? refuse(409, 'conflict', `The admin role always keeps ${missing}`, 'capabilities')
    : null;
}

/** `Night supervisor` becomes `night_supervisor`; a name with no Latin letters becomes `role`. */
function slug(name: string): string {
  const base = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 32);
  return /^[a-z]/.test(base) ? base : `role_${base}`.replace(/_$/, '');
}

async function freeKey(tx: PoolClient, tenantId: string, name: string): Promise<string> {
  const base = slug(name);
  for (let n = 1; ; n += 1) {
    const key = n === 1 ? base : `${base}_${n}`;
    if (!isBuiltIn(key) && !(await keyTaken(tx, tenantId, key))) return key;
  }
}

const snapshot = (role: { key: string; name: string | null; capabilities: readonly string[] }) => ({
  roleKey: role.key,
  name: role.name,
  capabilities: [...role.capabilities],
});

type Outcome<T> = { ok: true; value: T; status?: number } | { ok: false; refusal: Refusal };
const fail = (refusal: Refusal): Outcome<never> => ({ ok: false, refusal });

async function create(
  tx: PoolClient,
  ctx: AuthContext,
  body: unknown,
): Promise<Outcome<AccessRole>> {
  const parsed = accessRoleCreateSchema.safeParse(body);
  if (!parsed.success) return fail(fieldProblem(parsed.error));
  const { name, base } = parsed.data;
  const bad = unknownCapability(parsed.data.capabilities ?? []);
  if (bad) return fail(bad);
  await lockAccessWrites(tx, ctx.tenantId);
  if (await nameTaken(tx, ctx.tenantId, name, null))
    return fail(refuse(409, 'conflict', 'A role with that name already exists', 'name'));
  // left out, a new role starts with what its base holds at this plant now
  const start =
    parsed.data.capabilities ?? (await readRole(tx, ctx.tenantId, base))?.capabilities ?? [];
  const row = await insertAccessRole(tx, ctx.tenantId, {
    key: await freeKey(tx, ctx.tenantId, name),
    name,
    base,
    system: false,
    capabilities: cleanGrants(start),
  });
  await audit.record(tx, {
    tenantId: ctx.tenantId,
    loginId: ctx.loginId,
    action: 'access_role.create',
    entity: ENTITY,
    entityId: row.id,
    before: null,
    after: { ...snapshot(row), base },
  });
  return { ok: true, value: custom(row, 0), status: 201 };
}

/** What a change asks for, judged against the role as it stands; the refusal, or what the role becomes. */
async function nextState(
  tx: PoolClient,
  tenantId: string,
  before: AccessRole,
  patch: { name?: string; capabilities?: string[] },
): Promise<Refusal | { name: string; capabilities: string[] }> {
  if (before.system && patch.name !== undefined)
    return refuse(422, 'validation', 'A built-in role keeps its name', 'name');
  const name = patch.name ?? before.name ?? before.key;
  const capabilities = cleanGrants(patch.capabilities ?? before.capabilities);
  const floor = belowAdminFloor(before.base, before.system, capabilities);
  if (floor) return floor;
  const renamed = !before.system && name !== before.name;
  if (renamed && (await nameTaken(tx, tenantId, name, before.key)))
    return refuse(409, 'conflict', 'A role with that name already exists', 'name');
  return { name, capabilities };
}

async function change(
  tx: PoolClient,
  ctx: AuthContext,
  key: string,
  body: unknown,
): Promise<Outcome<AccessRole>> {
  const parsed = accessRolePatchSchema.safeParse(body);
  if (!parsed.success) return fail(fieldProblem(parsed.error));
  const bad = unknownCapability(parsed.data.capabilities ?? []);
  if (bad) return fail(bad);
  await lockAccessWrites(tx, ctx.tenantId);
  const before = await readRole(tx, ctx.tenantId, key);
  if (!before) return fail(unknownRole());
  const next = await nextState(tx, ctx.tenantId, before, parsed.data);
  if ('status' in next) return fail(next);
  const exists = (await accessRoleByKey(tx, ctx.tenantId, key)) !== undefined;
  const row = exists
    ? await updateAccessRole(tx, ctx.tenantId, key, next)
    : await insertAccessRole(tx, ctx.tenantId, { key, base: before.base, system: true, ...next });
  await audit.record(tx, {
    tenantId: ctx.tenantId,
    loginId: ctx.loginId,
    action: 'access_role.update',
    entity: ENTITY,
    entityId: row.id,
    before: snapshot(before),
    after: snapshot({ ...next, key, name: before.system ? null : next.name }),
  });
  return { ok: true, value: (await readRole(tx, ctx.tenantId, key))! };
}

/** Back to the built-in capabilities: the plant's own version of the role is removed. */
async function reset(tx: PoolClient, ctx: AuthContext, key: string): Promise<Outcome<AccessRole>> {
  if (!isBuiltIn(key)) return fail(unknownRole());
  await lockAccessWrites(tx, ctx.tenantId);
  const row = await accessRoleByKey(tx, ctx.tenantId, key);
  if (row) {
    await deleteAccessRole(tx, ctx.tenantId, key);
    await audit.record(tx, {
      tenantId: ctx.tenantId,
      loginId: ctx.loginId,
      action: 'access_role.reset',
      entity: ENTITY,
      entityId: row.id,
      before: snapshot({ key, name: null, capabilities: cleanGrants(row.capabilities) }),
      after: snapshot({ key, name: null, capabilities: DEFAULT_GRANTS[key] }),
    });
  }
  return { ok: true, value: (await readRole(tx, ctx.tenantId, key))! };
}

async function remove(
  tx: PoolClient,
  ctx: AuthContext,
  key: string,
): Promise<Outcome<{ ok: true }>> {
  await lockAccessWrites(tx, ctx.tenantId);
  const row = isBuiltIn(key) ? undefined : await accessRoleByKey(tx, ctx.tenantId, key);
  if (!row || row.system) return fail(unknownRole());
  const held = await loginsHolding(tx, ctx.tenantId, row.id);
  if (held > 0)
    return fail(
      refuse(409, 'conflict', `${held} login(s) hold this role. Move them to another role first`),
    );
  await deleteAccessRole(tx, ctx.tenantId, key);
  await audit.record(tx, {
    tenantId: ctx.tenantId,
    loginId: ctx.loginId,
    action: 'access_role.delete',
    entity: ENTITY,
    entityId: row.id,
    before: { ...snapshot(row), base: row.base },
    after: null,
  });
  return { ok: true, value: { ok: true } };
}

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

function decodeCursor(cursor: string | undefined): { at: string; id: string } | null | undefined {
  if (!cursor) return null;
  const [at = '', id = ''] = Buffer.from(cursor, 'base64url').toString('utf8').split('|');
  return isUuid(id) && !Number.isNaN(Date.parse(at)) ? { at, id } : undefined;
}

async function changes(pool: Pool, ctx: AuthContext, query: unknown, reply: FastifyReply) {
  const parsed = accessChangesQuerySchema.safeParse(query);
  if (!parsed.success) return send(reply, fieldProblem(parsed.error));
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

const isRead = (method: string): boolean => method === 'GET' || method === 'HEAD';

/**
 * The same sign-in, answered as another role would be (ADR 0130): its built-in base and its capabilities, so every
 * check downstream judges the role being looked at. Only for someone who may edit the access map, and only for
 * reads: nothing can be changed while looking, so the look can never do what the looker could not.
 */
export async function viewAs(
  pool: Pool,
  auth: AuthContext,
  view: { role: string; method: string },
): Promise<AuthContext | Refusal> {
  const { loginId, personId, shared, grants } = auth;
  const role = auth.role as ActorContext['role'];
  if (auth.supportGrantId || !canManageAccess({ role, loginId, personId, shared, grants }))
    return refuse(403, 'forbidden', 'You do not have permission for this action');
  if (!isRead(view.method))
    return refuse(
      403,
      'view_only',
      'You are viewing as another role. Leave the view to make changes',
    );
  const target = await findRole(pool, auth.tenantId, view.role);
  if (!target) return unknownRole();
  return {
    ...auth,
    role: target.base,
    grants: target.capabilities,
    accessRole: target.id && target.name ? { id: target.id, name: target.name } : null,
    viewingAs: target.name ?? target.key,
  };
}

export function registerAccessRoutes(app: FastifyInstance, pool: Pool): void {
  const url = '/api/v1/access';
  const write = async <T>(
    request: FastifyRequest,
    reply: FastifyReply,
    run: (tx: PoolClient, ctx: AuthContext) => Promise<Outcome<T>>,
  ) => {
    const ctx = await manager(pool, request, reply);
    if (!ctx) return;
    const outcome = await withTenant(pool, ctx.tenantId, (tx) => run(tx, ctx));
    if (!outcome.ok) return send(reply, outcome.refusal);
    return reply.code(outcome.status ?? 200).send(outcome.value);
  };
  const keyOf = (request: FastifyRequest) => (request.params as { key: string }).key;

  app.get(url, async (request, reply) => {
    const ctx = await manager(pool, request, reply);
    if (!ctx) return;
    const roles = await withTenant(pool, ctx.tenantId, (tx) => readRoles(tx, ctx.tenantId));
    const map: AccessMap = { modules: MODULES, roles, adminFloor: [...ADMIN_FLOOR] };
    return reply.send(map);
  });
  app.get(`${url}/changes`, async (request, reply) => {
    const ctx = await manager(pool, request, reply);
    if (ctx) await changes(pool, ctx, request.query, reply);
  });
  app.post(`${url}/roles`, (request, reply) =>
    write(request, reply, (tx, ctx) => create(tx, ctx, request.body)),
  );
  app.put(`${url}/roles/:key`, (request, reply) =>
    write(request, reply, (tx, ctx) => change(tx, ctx, keyOf(request), request.body)),
  );
  app.post(`${url}/roles/:key/reset`, (request, reply) =>
    write(request, reply, (tx, ctx) => reset(tx, ctx, keyOf(request))),
  );
  app.delete(`${url}/roles/:key`, (request, reply) =>
    write(request, reply, (tx, ctx) => remove(tx, ctx, keyOf(request))),
  );
}
