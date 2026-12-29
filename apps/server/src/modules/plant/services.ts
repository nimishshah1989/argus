import { randomUUID } from 'node:crypto';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import type { Pool, PoolClient } from 'pg';
import { canSettingsLists } from '@uptimo/domain';
import {
  groupOfKind,
  serviceLineCreateSchema,
  serviceLinePatchSchema,
  serviceRemindSchema,
  type AssetKind,
  type ServiceLineCreate,
  type ServiceLinePatch,
  type ServiceRemind,
} from '@uptimo/shared';
import {
  contract,
  fieldProblem,
  idOrNotFound,
  refuse,
  withTenant,
  type Refusal,
} from '../../kernel/index.js';
import { requireAuth } from '../identity/index.js';
import { audit } from '../ops/index.js';
import { actorOf, forbidden } from './actor.js';
import { registerStore } from './repo/asset-registers.js';
import {
  contractLineIds,
  saveServiceRemind,
  serviceRemindDays,
  serviceTypeById,
} from './repo/service-types.js';
import { registers } from './settings-registers.js';
import { create, edit, type Ctx } from './settings-routes.js';

/**
 * The lines of Settings > Services as the machine page card writes them (ADR 0343): one line saved for several machines
 * (one register row each, on one contract), a change to a shared line for all of its machines or for one, and the
 * reminder window of each heading. Every row goes through the register resource, so each is checked and audited as
 * the Services list's own form does; a refused row undoes the whole save.
 */

const BASE = '/api/v1/settings/services';
type Reply = Record<string, unknown>;

/** Thrown inside the transaction to undo every row already written and answer with the refusal. */
class Undo extends Error {
  constructor(readonly outcome: Refusal) {
    super('undo');
  }
}

const UNKNOWN_TYPE = refuse(422, 'validation', 'Unknown service type', 'serviceTypeId');
const UNKNOWN_LINE = refuse(404, 'not_found', 'Unknown service line', 'id');

async function gated(pool: Pool, request: FastifyRequest, reply: FastifyReply) {
  const ctx = await requireAuth(pool, request, reply);
  if (!ctx) return null;
  if (!canSettingsLists(actorOf(ctx))) {
    forbidden(reply);
    return null;
  }
  return ctx;
}

async function send(
  pool: Pool,
  ctx: Ctx,
  reply: FastifyReply,
  work: (tx: PoolClient) => Promise<Refusal>,
): Promise<void> {
  try {
    const outcome = await withTenant(pool, ctx.tenantId, work);
    reply.code(outcome.status).send(outcome.body);
  } catch (error) {
    if (!(error instanceof Undo)) throw error;
    reply.code(error.outcome.status).send(error.outcome.body);
  }
}

/** The register fields a line sets, without the ones it left out. */
function lineFields(line: Partial<ServiceLinePatch & ServiceLineCreate>): Reply {
  const keys = [
    'serviceTypeId',
    'startsOn',
    'months',
    'vendor',
    'reference',
    'notRenewing',
    'ownerPersonId',
  ] as const;
  return Object.fromEntries(keys.filter((key) => key in line).map((key) => [key, line[key]]));
}

/** A new line: one register row per machine, on one contract when there are several. */
async function createLines(tx: PoolClient, ctx: Ctx, line: ServiceLineCreate): Promise<Refusal> {
  const type = await serviceTypeById(tx, line.serviceTypeId);
  if (!type) return UNKNOWN_TYPE;
  const kind = type.kind as AssetKind;
  const remind = await serviceRemindDays(tx);
  const machineIds = [...new Set(line.machineIds)];
  const contractId = machineIds.length > 1 ? randomUUID() : null;
  const ids: string[] = [];
  for (const machineId of machineIds) {
    const made = await create(tx, ctx, registers, {
      ...lineFields(line),
      kind,
      machineId,
      contractId,
      leadDays: remind[groupOfKind(kind)],
    });
    if (made.status >= 300) throw new Undo(made);
    ids.push((made.body as Reply).id as string);
  }
  return { status: 201, body: { ids } };
}

/**
 * A change to a line. `all` changes every machine on its contract; `one` changes this machine alone and, when the line
 * was shared, takes it out of the contract (the rest keep theirs).
 */
async function changeLine(
  tx: PoolClient,
  ctx: Ctx,
  id: string,
  patch: ServiceLinePatch,
): Promise<Refusal> {
  const current = await registerStore.one(tx, id);
  if (!current) return UNKNOWN_LINE;
  const fields = lineFields(patch);
  if (patch.serviceTypeId) {
    const type = await serviceTypeById(tx, patch.serviceTypeId);
    if (!type) return UNKNOWN_TYPE;
    fields.kind = type.kind;
  }
  const shared = await contractLineIds(tx, id);
  const ids = patch.scope === 'all' ? shared : [id];
  if (patch.scope === 'one' && shared.length > 1) fields.contractId = null;
  for (const lineId of ids) {
    const changed = await edit(tx, ctx, registers, { id: lineId, patch: fields });
    if (changed.status >= 300) throw new Undo(changed);
  }
  return { status: 200, body: { ids } };
}

async function changeRemind(tx: PoolClient, ctx: Ctx, body: ServiceRemind): Promise<Refusal> {
  const saved = await saveServiceRemind(tx, ctx.tenantId, body.group, body.days);
  await audit.record(tx, {
    tenantId: ctx.tenantId,
    loginId: ctx.loginId,
    supportGrantId: ctx.supportGrantId,
    action: 'service.remind',
    entity: 'setting',
    entityId: saved.settingId,
    before: { group: body.group, days: saved.before },
    after: { group: body.group, days: body.days, lines: saved.lines },
  });
  return { status: 200, body: await serviceRemindDays(tx) };
}

export function registerServiceRoutes(app: FastifyInstance, pool: Pool): void {
  app.get(`${BASE}/remind`, async (request, reply) => {
    const ctx = await gated(pool, request, reply);
    if (!ctx) return;
    await send(pool, ctx, reply, async (tx) => ({
      status: 200,
      body: await serviceRemindDays(tx),
    }));
  });
  app.put(`${BASE}/remind`, contract({ body: serviceRemindSchema }), async (request, reply) => {
    const ctx = await gated(pool, request, reply);
    if (!ctx) return;
    const parsed = serviceRemindSchema.safeParse(request.body);
    if (!parsed.success) {
      const problem = fieldProblem(parsed.error);
      return reply.code(problem.status).send(problem.body);
    }
    await send(pool, ctx, reply, (tx) => changeRemind(tx, ctx, parsed.data));
  });
  app.post(`${BASE}/lines`, contract({ body: serviceLineCreateSchema }), async (request, reply) => {
    const ctx = await gated(pool, request, reply);
    if (!ctx) return;
    const parsed = serviceLineCreateSchema.safeParse(request.body);
    if (!parsed.success) {
      const problem = fieldProblem(parsed.error);
      return reply.code(problem.status).send(problem.body);
    }
    await send(pool, ctx, reply, (tx) => createLines(tx, ctx, parsed.data));
  });
  app.patch(
    `${BASE}/lines/:id`,
    contract({ body: serviceLinePatchSchema }),
    async (request, reply) => {
      const ctx = await gated(pool, request, reply);
      if (!ctx) return;
      const { id } = request.params as { id: string };
      if (!idOrNotFound(reply, id, 'service line')) return;
      const parsed = serviceLinePatchSchema.safeParse(request.body);
      if (!parsed.success) {
        const problem = fieldProblem(parsed.error);
        return reply.code(problem.status).send(problem.body);
      }
      await send(pool, ctx, reply, (tx) => changeLine(tx, ctx, id, parsed.data));
    },
  );
}
