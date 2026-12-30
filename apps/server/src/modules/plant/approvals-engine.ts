import { randomUUID } from 'node:crypto';
import type { FastifyInstance, FastifyRequest } from 'fastify';
import type { Pool, PoolClient } from 'pg';
import {
  APPROVAL_FALLBACK_DAYS,
  APPROVER,
  apiError,
  type ApprovalChange,
  type ApprovalKind,
  type ApprovalsReply,
} from '@uptimo/shared';
import {
  approvalGatesOf,
  approvedReplayOf,
  withTenant,
  type AuthContext,
} from '../../kernel/index.js';
import { peopleInRoles } from '../identity/index.js';
import { audit } from '../ops/index.js';
import {
  insertChange,
  readChanges,
  readSwitches,
  sameWaiting,
  type ChangeRow,
  type StoredChange,
} from './repo/approvals.js';

type Db = Pick<PoolClient, 'query'>;

const DAY_MS = 86_400_000;
/** Decided changes stay on the list this long. */
const KEEP_DAYS = 30;

const APPROVER_WORDS: Record<ApprovalKind, string> = {
  closedBreakdown: 'the plant head',
  machineOut: 'the plant head',
  pmMove: 'the maintenance head',
  access: 'another admin',
  replaceUpload: 'an admin',
};

/** The refusal a held change answers with: an error to the screen, so no screen shows it as done. */
export function waitingMessage(kind: ApprovalKind): string {
  return `Sent for approval. It counts once ${APPROVER_WORDS[kind]} approves it in the Action Center. You can withdraw it there while it waits.`;
}

export const nameOf = (auth: AuthContext): string => auth.personName ?? auth.username;

const LEADERS = new Set(['head', 'plant_head', 'admin']);

/** Whether this sign-in may approve or refuse the change: the named role, or any admin after two days or when there is nobody else. */
export async function mayDecide(
  tx: Db,
  auth: AuthContext,
  change: StoredChange,
  now: number,
): Promise<boolean> {
  if (auth.shared || auth.loginId === change.maker.loginId || auth.viewingAs) return false;
  const role = APPROVER[change.kind];
  if (auth.role === role) return true;
  if (auth.role !== 'admin') return false;
  if (now - Date.parse(change.madeAt) >= APPROVAL_FALLBACK_DAYS * DAY_MS) return true;
  const others = (await peopleInRoles(tx, auth.tenantId, [role])).filter(
    (id) => id !== change.maker.personId && id !== auth.personId,
  );
  return others.length === 0;
}

async function toReply(
  tx: Db,
  auth: AuthContext,
  row: ChangeRow,
  now: number,
): Promise<ApprovalChange> {
  const c = row.value;
  const waiting = c.status === 'waiting';
  return {
    id: row.id,
    kind: c.kind,
    subject: c.subject,
    detail: c.detail,
    status: c.status,
    madeBy: { loginId: c.maker.loginId, name: c.maker.name },
    madeAt: c.madeAt,
    decidedBy: c.decidedBy,
    decidedAt: c.decidedAt,
    note: c.note,
    problem: c.problem,
    canApprove: waiting && (await mayDecide(tx, auth, c, now)),
    canWithdraw: waiting && auth.loginId === c.maker.loginId && !auth.viewingAs,
  };
}

/** Fewer than two admins on a personal login that is on: "another admin" cannot exist, so "access" stays off. */
export async function oneAdmin(tx: Db, tenantId: string): Promise<boolean> {
  return (await peopleInRoles(tx, tenantId, ['admin'])).length < 2;
}

/** What the reader sees: a head, plant head or admin sees every change; anyone else their own. */
export async function approvalsReply(tx: Db, auth: AuthContext): Promise<ApprovalsReply> {
  const now = Date.now();
  const rows = (await readChanges(tx, KEEP_DAYS)).filter(
    (row) => LEADERS.has(auth.role) || row.value.maker.loginId === auth.loginId,
  );
  const changes: ApprovalChange[] = [];
  for (const row of rows) changes.push(await toReply(tx, auth, row, now));
  return {
    on: await readSwitches(tx),
    canSwitch: auth.grants.includes('people.access_map') && !auth.viewingAs,
    oneAdmin: await oneAdmin(tx, auth.tenantId),
    changes,
  };
}

/** Keeps a gated request as a waiting change, or finds the same one already waiting. Returns its id. */
async function hold(
  tx: Db,
  input: {
    request: FastifyRequest;
    auth: AuthContext;
    kind: ApprovalKind;
    change: { subject: string; detail: string };
  },
): Promise<string> {
  const { request, auth, kind, change } = input;
  const body = request.body ?? null;
  const same = await sameWaiting(tx, {
    method: request.method,
    url: request.url,
    body,
    loginId: auth.loginId,
  });
  if (same) return same;
  const id = randomUUID();
  const stored: StoredChange = {
    kind,
    status: 'waiting',
    method: request.method,
    url: request.url,
    route: request.routeOptions.url ?? '',
    body,
    subject: change.subject,
    detail: change.detail,
    maker: {
      loginId: auth.loginId,
      username: auth.username,
      name: nameOf(auth),
      role: auth.role,
      personId: auth.personId,
    },
    madeAt: new Date().toISOString(),
    decidedBy: null,
    decidedAt: null,
    note: null,
    problem: null,
  };
  await insertChange(tx, auth.tenantId, id, stored);
  await audit.record(tx, {
    tenantId: auth.tenantId,
    loginId: auth.loginId,
    supportGrantId: auth.supportGrantId,
    action: 'approval.wait',
    entity: 'setting',
    entityId: id,
    before: null,
    after: { kind, subject: change.subject, detail: change.detail },
  });
  return id;
}

/**
 * The one hook every gated write passes (ADR 0349): when its approval is on and the module's check says this request
 * is one that waits, the request is kept and answered with `approval_waiting`; the route's handler never runs. An
 * approved change made again as its maker passes straight through.
 */
export function registerApprovalHook(app: FastifyInstance, pool: Pool): void {
  app.addHook('preHandler', async (request, reply) => {
    const found = approvalGatesOf(app, request.method, request.routeOptions.url);
    const auth = request.auth;
    if (
      !found.length ||
      !auth ||
      auth.viewingAs ||
      auth.supportGrantId ||
      approvedReplayOf(request)
    )
      return;
    const held = await withTenant(pool, auth.tenantId, async (tx) => {
      const on = await readSwitches(tx);
      for (const gate of found) {
        if (!on.includes(gate.kind)) continue;
        const change = await gate.check(tx, request, auth);
        if (change)
          return {
            kind: gate.kind,
            id: await hold(tx, { request, auth, kind: gate.kind, change }),
          };
      }
      return null;
    });
    if (held === null) return;
    return reply
      .code(409)
      .send(apiError('approval_waiting', waitingMessage(held.kind), undefined, {}));
  });
}
