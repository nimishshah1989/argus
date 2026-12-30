import { randomUUID } from 'node:crypto';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import type { Pool } from 'pg';
import {
  APPROVAL_KINDS,
  approvalDecisionSchema,
  approvalSwitchesSchema,
  type ApprovalDecision,
} from '@uptimo/shared';
import {
  contract,
  idOrNotFound,
  refuse,
  REPLAY_HEADER,
  replayKey,
  withTenant,
  type AuthContext,
  type Refusal,
} from '../../kernel/index.js';
import { accessRoleOf, findLogin, grantsOf, requireAuth } from '../identity/index.js';
import { audit } from '../ops/index.js';
import { approvalsReply, mayDecide, nameOf, oneAdmin } from './approvals-engine.js';
import { lockChange, readSwitches, saveChange, writeSwitches } from './repo/approvals.js';
import type { StoredChange } from './repo/approvals.js';

const URL = '/api/v1/approvals';
const FORBIDDEN = refuse(403, 'forbidden', 'You do not have permission for this action');
const UNKNOWN = refuse(404, 'not_found', 'Unknown approval', 'id');
const ONE_ADMIN = refuse(
  409,
  'conflict',
  'This plant has one admin. A change to access needs another admin to approve it, so this stays off until there are two.',
);
const DECIDED = refuse(409, 'conflict', 'This change was already decided or withdrawn');

type Outcome = Refusal | { status: 200; body: unknown };

/** Every approvals route asks for a sign-in that holds its own Action Center (`actions.mine`). */
async function signedIn(
  pool: Pool,
  request: FastifyRequest,
  reply: FastifyReply,
): Promise<AuthContext | null> {
  const auth = await requireAuth(pool, request, reply);
  if (!auth) return null;
  if (!auth.grants.includes('actions.mine')) {
    reply.code(FORBIDDEN.status).send(FORBIDDEN.body);
    return null;
  }
  return auth;
}

async function track(
  pool: Pool,
  auth: AuthContext,
  input: { id: string; change: StoredChange },
): Promise<void> {
  const { id, change } = input;
  await withTenant(pool, auth.tenantId, async (tx) => {
    await saveChange(tx, id, change);
    await audit.record(tx, {
      tenantId: auth.tenantId,
      loginId: auth.loginId,
      supportGrantId: auth.supportGrantId,
      action: 'approval.approve',
      entity: 'setting',
      entityId: id,
      before: { status: 'waiting' },
      after: { status: change.status, kind: change.kind, subject: change.subject },
    });
  });
}

/** The maker's sign-in as it is now: their current rights, or why the change can no longer be made as them. */
async function makerNow(
  pool: Pool,
  tenantId: string,
  change: StoredChange,
): Promise<AuthContext | string> {
  const row = await findLogin(pool, tenantId, change.maker.username);
  if (!row || row.id !== change.maker.loginId || row.disabled_at)
    return 'The person who made this change no longer has a login, so it cannot be made.';
  return {
    token: '',
    tenantId,
    loginId: row.id,
    username: row.username,
    role: row.role,
    shared: row.shared,
    personId: row.person_id,
    personName: change.maker.name,
    personTitle: null,
    mustChangePassword: false,
    cell: row.cell,
    grants: grantsOf(row),
    accessRole: accessRoleOf(row),
  };
}

/** Makes the approved change, as its maker, through its own route: every rule and audit line of that route applies. */
async function makeAgain(
  app: FastifyInstance,
  input: { host: string; maker: AuthContext; id: string; change: StoredChange },
): Promise<string | null> {
  const { host, maker, id, change } = input;
  const body = change.body;
  const res = await app.inject({
    method: change.method as 'PUT',
    url: change.url,
    headers: {
      [REPLAY_HEADER]: replayKey(maker, id),
      host,
      'idempotency-key': randomUUID(),
      ...(body === null ? {} : { 'content-type': 'application/json' }),
    },
    ...(body === null ? {} : { payload: JSON.stringify(body) }),
  });
  if (res.statusCode < 400) return null;
  const message = (res.json() as { error?: { message?: string } }).error?.message;
  return message ?? 'The change could not be made';
}

async function approve(
  server: { app: FastifyInstance; pool: Pool; host: string },
  auth: AuthContext,
  input: { id: string; note: string | null },
): Promise<Outcome> {
  const { pool } = server;
  // The change is marked approved before it is made, so two approvers at once cannot make it twice.
  const claimed = await withTenant(pool, auth.tenantId, async (tx) => {
    const row = await lockChange(tx, input.id);
    if (!row) return UNKNOWN;
    if (row.value.status !== 'waiting') return DECIDED;
    if (!(await mayDecide(tx, auth, row.value, Date.now()))) return FORBIDDEN;
    const next: StoredChange = {
      ...row.value,
      status: 'approved',
      decidedBy: { loginId: auth.loginId, name: nameOf(auth) },
      decidedAt: new Date().toISOString(),
      note: input.note,
      problem: null,
    };
    await saveChange(tx, input.id, next);
    return { change: next, before: row.value };
  });
  if ('status' in claimed) return claimed;
  const maker = await makerNow(pool, auth.tenantId, claimed.change);
  const problem =
    typeof maker === 'string'
      ? maker
      : await makeAgain(server.app, {
          host: server.host,
          maker,
          id: input.id,
          change: claimed.change,
        });
  if (problem) {
    // Nothing was made: the change waits again, with the reason, for the maker to withdraw or someone to retry.
    await withTenant(pool, auth.tenantId, (tx) =>
      saveChange(tx, input.id, { ...claimed.before, problem }),
    );
    return refuse(409, 'conflict', problem);
  }
  await track(pool, auth, { id: input.id, change: claimed.change });
  return {
    status: 200,
    body: await withTenant(pool, auth.tenantId, (tx) => approvalsReply(tx, auth)),
  };
}

async function close(
  pool: Pool,
  auth: AuthContext,
  input: { id: string; note: string | null; how: 'refused' | 'withdrawn' },
): Promise<Outcome> {
  return withTenant(pool, auth.tenantId, async (tx) => {
    const row = await lockChange(tx, input.id);
    if (!row) return UNKNOWN;
    if (row.value.status !== 'waiting') return DECIDED;
    const allowed =
      input.how === 'withdrawn'
        ? row.value.maker.loginId === auth.loginId && !auth.viewingAs
        : await mayDecide(tx, auth, row.value, Date.now());
    if (!allowed) return FORBIDDEN;
    const next: StoredChange = {
      ...row.value,
      status: input.how,
      decidedBy: { loginId: auth.loginId, name: nameOf(auth) },
      decidedAt: new Date().toISOString(),
      note: input.note,
    };
    await saveChange(tx, input.id, next);
    await audit.record(tx, {
      tenantId: auth.tenantId,
      loginId: auth.loginId,
      supportGrantId: auth.supportGrantId,
      action: input.how === 'refused' ? 'approval.refuse' : 'approval.withdraw',
      entity: 'setting',
      entityId: input.id,
      before: { status: 'waiting' },
      after: { status: input.how, kind: next.kind, subject: next.subject },
    });
    return { status: 200 as const, body: await approvalsReply(tx, auth) };
  });
}

async function switches(pool: Pool, auth: AuthContext, on: readonly string[]): Promise<Outcome> {
  if (!auth.grants.includes('people.access_map') || auth.viewingAs || auth.supportGrantId)
    return FORBIDDEN;
  const kinds = APPROVAL_KINDS.filter((kind) => on.includes(kind));
  return withTenant(pool, auth.tenantId, async (tx) => {
    const before = await readSwitches(tx);
    if (
      kinds.includes('access') &&
      !before.includes('access') &&
      (await oneAdmin(tx, auth.tenantId))
    )
      return ONE_ADMIN;
    if (before.join() !== kinds.join()) {
      await writeSwitches(tx, auth.tenantId, kinds);
      await audit.record(tx, {
        tenantId: auth.tenantId,
        loginId: auth.loginId,
        supportGrantId: auth.supportGrantId,
        action: 'approval.switches',
        entity: 'setting',
        entityId: null,
        before: { on: before },
        after: { on: kinds },
      });
    }
    return { status: 200 as const, body: await approvalsReply(tx, auth) };
  });
}

/** `GET/PUT /api/v1/approvals…` (S87, ADR 0349): the switches and the changes that wait, with their decisions. */
export function registerApprovalRoutes(app: FastifyInstance, pool: Pool): void {
  const send = (reply: FastifyReply, outcome: Outcome) =>
    reply.code(outcome.status).send(outcome.body);
  app.get(URL, async (request, reply) => {
    const auth = await signedIn(pool, request, reply);
    if (auth) reply.send(await withTenant(pool, auth.tenantId, (tx) => approvalsReply(tx, auth)));
  });
  app.put(`${URL}/switches`, contract({ body: approvalSwitchesSchema }), async (request, reply) => {
    const auth = await signedIn(pool, request, reply);
    if (auth)
      send(reply, await switches(pool, auth, approvalSwitchesSchema.parse(request.body).on));
  });
  const decision = (
    name: string,
    run: (
      auth: AuthContext,
      id: string,
      note: string | null,
      request: FastifyRequest,
    ) => Promise<Outcome>,
  ) =>
    app.post(
      `${URL}/:id/${name}`,
      contract({ body: approvalDecisionSchema }),
      async (request, reply) => {
        const auth = await signedIn(pool, request, reply);
        if (!auth) return;
        const { id } = request.params as { id: string };
        if (!idOrNotFound(reply, id, 'approval')) return;
        const body = (request.body ?? {}) as ApprovalDecision;
        send(reply, await run(auth, id, body.note?.length ? body.note : null, request));
      },
    );
  decision('approve', (auth, id, note, request) =>
    approve({ app, pool, host: request.headers.host ?? '' }, auth, { id, note }),
  );
  decision('refuse', (auth, id, note) => close(pool, auth, { id, note, how: 'refused' }));
  decision('withdraw', (auth, id, note) => close(pool, auth, { id, note, how: 'withdrawn' }));
}
