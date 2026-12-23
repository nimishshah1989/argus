import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import type { Pool, PoolClient } from 'pg';
import type { ActorContext } from '@uptimo/domain';
import { canPlanPm, canReadPmOccurrences } from '@uptimo/domain/pm-lifecycle';
import type { PmChecklistItem } from '@uptimo/shared';
import {
  machinePmTypeCreateSchema,
  machinePmTypePatchSchema,
  type MachinePmType,
  type MachinePmTypePatch,
  type MachinePmTypesReply,
} from '@uptimo/shared/pm-types';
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
import { pmChecklistFor } from './repo/pm-checklists.js';
import { saveMachineTypeChange, typedPmPlans, type MachineTypedPlan } from './repo/pm-types.js';
import { exists } from './repo/plant-settings.js';
import { pmPlanForMachine, type PmPlan } from './repo/records.js';
import { pmTypes } from './settings-pm-types.js';
import { create, edit, type Ctx } from './settings-routes.js';

/**
 * The PMs of one machine (ADR 0278, Bhaven's PM30): the full PM first, then the types it takes from its category or was
 * given alone. Whoever plans PMs sets this machine's own frequency and time, switches a type off here, or adds a type
 * for this machine only. The company's list is Settings > PM types.
 */

const BASE = '/api/v1/machines/:id/pm-types';
type Auth = NonNullable<Awaited<ReturnType<typeof requireAuth>>>;
type Sent = { status: number; body: unknown };

const UNKNOWN_MACHINE = refuse(404, 'not_found', 'Unknown machine', 'id');
const UNKNOWN_TYPE = refuse(404, 'not_found', 'This machine has no such PM type', 'typeId');
const ITS_TYPES = 'The name, who does it and the points are set in Settings > PM types';

const facts = (plan: PmPlan) => ({
  intervalDays: plan.intervalDays,
  standardMinutes: plan.standardMinutes,
  lastDoneOn: plan.lastDoneOn,
  createdAt: plan.createdAt.toISOString(),
});

const typedLine = (plan: MachineTypedPlan): MachinePmType => ({
  ...facts(plan),
  typeId: plan.type.id,
  planId: plan.id,
  name: plan.type.name,
  standard: plan.standard,
  doneBy: plan.type.doneBy,
  askProduction: plan.type.askProduction,
  checklist: plan.checklist as PmChecklistItem[],
  coveredByBigger: plan.type.coveredByBigger,
  active: plan.ownActive,
  offReason: plan.offReason,
  onlyHere: plan.onlyHere,
});

async function machineTypes(
  tx: PoolClient,
  tenantId: string,
  machineId: string,
): Promise<MachinePmTypesReply> {
  const full = await pmPlanForMachine(tx, tenantId, machineId);
  const first: MachinePmType[] = full
    ? [
        {
          ...facts(full),
          typeId: null,
          planId: full.machineId === null ? null : full.id,
          name: full.title,
          standard: null,
          doneBy: 'maintenance',
          askProduction: true,
          checklist: (await pmChecklistFor(tx, tenantId, machineId, full)) as PmChecklistItem[],
          coveredByBigger: false,
          active: true,
          offReason: null,
          onlyHere: false,
        },
      ]
    : [];
  return { items: [...first, ...(await typedPmPlans(tx, tenantId, [machineId])).map(typedLine)] };
}

const ctxOf = (auth: Auth): Ctx => auth;

/** What an edit asks of the type itself; a shared type is not changed from one machine's page. */
function typePart(patch: MachinePmTypePatch): Record<string, unknown> {
  const { name, doneBy, askProduction, coveredByBigger, checklist } = patch;
  return Object.fromEntries(
    Object.entries({ name, doneBy, askProduction, coveredByBigger, checklist }).filter(
      ([, v]) => v !== undefined,
    ),
  );
}

/** A machine's own type is edited whole: its figures are the type's own, not a difference from it. */
async function editOwn(
  tx: PoolClient,
  auth: Auth,
  plan: MachineTypedPlan,
  patch: MachinePmTypePatch,
): Promise<Refusal | null> {
  if (patch.intervalDays === null)
    return refuse(422, 'validation', 'Say how often it comes round', 'intervalDays');
  const { active: _switch, offReason: _why, ...values } = patch;
  if (Object.keys(values).length === 0) return null;
  const outcome = await edit(tx, ctxOf(auth), pmTypes, { id: plan.type.id, patch: values });
  return outcome.status < 300 ? null : outcome;
}

async function change(
  tx: PoolClient,
  auth: Auth,
  target: { machineId: string; typeId: string },
  patch: MachinePmTypePatch,
): Promise<Sent> {
  const { machineId, typeId } = target;
  const plan = (await typedPmPlans(tx, auth.tenantId, [machineId])).find(
    (p) => p.type.id === typeId,
  );
  if (!plan) return UNKNOWN_TYPE;
  if (!plan.onlyHere && Object.keys(typePart(patch)).length > 0)
    return refuse(422, 'validation', ITS_TYPES, Object.keys(typePart(patch))[0]);
  if (patch.active === false && plan.ownActive && !patch.offReason)
    return refuse(422, 'validation', 'Say why it is not done on this machine', 'offReason');
  if (plan.onlyHere) {
    const refused = await editOwn(tx, auth, plan, patch);
    if (refused) return refused;
  }
  const mine = plan.onlyHere
    ? { active: patch.active, offReason: patch.offReason }
    : {
        intervalDays: patch.intervalDays,
        standardMinutes: patch.standardMinutes,
        active: patch.active,
        offReason: patch.offReason,
      };
  await saveMachineTypeChange(tx, plan.id, mine);
  const after = await machineTypes(tx, auth.tenantId, machineId);
  const line = after.items.find((item) => item.typeId === typeId);
  const audited = (item: MachinePmType | undefined) => ({
    type: item?.name ?? null,
    intervalDays: item?.intervalDays ?? null,
    standardMinutes: item?.standardMinutes ?? null,
    active: item?.active ?? null,
    offReason: item?.offReason ?? null,
  });
  await audit.record(tx, {
    tenantId: auth.tenantId,
    loginId: auth.loginId,
    supportGrantId: auth.supportGrantId,
    action: 'machine.pm_type',
    entity: 'machine',
    entityId: machineId,
    before: audited(typedLine(plan)),
    after: audited(line),
  });
  return { status: 200, body: after };
}

type Work = (
  tx: PoolClient,
  auth: Auth,
  machineId: string,
  request: FastifyRequest,
) => Promise<Sent>;

/** Signs in, asks the permission, checks the machine, then runs the work in the plant's transaction. */
function guarded(pool: Pool, can: (actor: ActorContext) => boolean, work: Work) {
  return async (request: FastifyRequest, reply: FastifyReply) => {
    const auth = await requireAuth(pool, request, reply);
    if (!auth) return;
    if (!can(actorOf(auth))) return forbidden(reply);
    const { id } = request.params as { id: string };
    if (!idOrNotFound(reply, id, 'machine')) return;
    try {
      const sent = await withTenant(pool, auth.tenantId, async (tx) =>
        (await exists(tx, 'machine', id)) ? work(tx, auth, id, request) : UNKNOWN_MACHINE,
      );
      return reply.code(sent.status).send(sent.body);
    } catch (error) {
      if ((error as { code?: string }).code !== '23505') throw error;
      const taken = refuse(409, 'conflict', pmTypes.taken as string, 'name');
      return reply.code(taken.status).send(taken.body);
    }
  };
}

export function registerMachinePmTypeRoutes(app: FastifyInstance, pool: Pool): void {
  app.get(
    BASE,
    guarded(pool, canReadPmOccurrences, async (tx, auth, id) => ({
      status: 200,
      body: await machineTypes(tx, auth.tenantId, id),
    })),
  );
  app.post(
    BASE,
    contract({ body: machinePmTypeCreateSchema }),
    guarded(pool, canPlanPm, async (tx, auth, id, request) => {
      const parsed = machinePmTypeCreateSchema.safeParse(request.body);
      if (!parsed.success) return fieldProblem(parsed.error);
      const made = await create(tx, ctxOf(auth), pmTypes, { ...parsed.data, machineId: id });
      if (made.status >= 300) return made;
      return { status: 201, body: await machineTypes(tx, auth.tenantId, id) };
    }),
  );
  app.put(
    `${BASE}/:typeId`,
    contract({ body: machinePmTypePatchSchema }),
    async (request, reply) => {
      const { typeId } = request.params as { typeId: string };
      if (!idOrNotFound(reply, typeId, 'PM type')) return;
      return guarded(pool, canPlanPm, async (tx, auth, id, asked) => {
        const parsed = machinePmTypePatchSchema.safeParse(asked.body);
        if (!parsed.success) return fieldProblem(parsed.error);
        return change(tx, auth, { machineId: id, typeId }, parsed.data);
      })(request, reply);
    },
  );
}
