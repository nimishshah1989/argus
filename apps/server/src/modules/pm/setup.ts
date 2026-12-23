import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { pmWorkingDayFrom } from '@uptimo/domain';
import { canPlanPm, canSetPmTypes } from '@uptimo/domain/pm-lifecycle';
import type { ActorContext } from '@uptimo/domain';
import { pmNextDue } from '@uptimo/shared';
import {
  PM_SETUP_FULL,
  pmSetupPutSchema,
  pmSetupQuerySchema,
  type PmSetupMachinePm,
  type PmSetupPut,
  type PmSetupReply,
} from '@uptimo/shared/pm-setup';
import {
  contract,
  idOrNotFound,
  refuse,
  withTenant,
  type AppConfig,
  type Refusal,
} from '../../kernel/index.js';
import { requireAuth, tenantInfo } from '../identity/index.js';
import { audit } from '../ops/index.js';
import {
  categoryPmPlan,
  machinesByIds,
  machinesOfKind,
  pmMachineKinds,
  pmPlansForScheduling,
  pmTypesOfKind,
  saveMachineTypeChange,
  startFullPm,
  typedPmPlans,
  type MachineTypedPlan,
  type PmScheduledPlan,
} from '../plant/index.js';
import { lockPmSchedule } from '../tickets/index.js';
import { runPmCommand } from './commands.js';
import { isDirect, isRefusal, pmEnv, type PmEnv } from './core.js';
import { parsed, pmActor, send } from './http.js';
import type { OccurrenceRow } from './repo/occurrences.js';
import { firstOpenDates } from './repo/type-dates.js';
import { addDate, isCheckPlan, nextDay, planTypeDates } from './type-dates.js';

/**
 * The PM setup of one kind of machine (ADR 0278, second addendum): one read of its full PM and its other types with, for
 * every machine, which it has and when each comes next; and one save per PM of who has it and from which day.
 */

type Entry = PmSetupPut['machines'][number];

/** The first open date of a machine's full PM, and of each of its other PMs by plan. */
interface OpenDates {
  full: ReadonlyMap<string, OccurrenceRow>;
  ofPlan: ReadonlyMap<string, OccurrenceRow>;
}

async function openDates(
  env: PmEnv,
  machineIds: readonly string[],
  typed: readonly MachineTypedPlan[],
): Promise<OpenDates> {
  const others = new Set(typed.map((plan) => plan.id));
  const full = new Map<string, OccurrenceRow>();
  const ofPlan = new Map<string, OccurrenceRow>();
  for (const occ of await firstOpenDates(env.client, env.tenantId, machineIds)) {
    if (others.has(occ.planId)) ofPlan.set(occ.planId, occ);
    else if ((full.get(occ.machineId)?.plannedOn ?? '9999') > occ.plannedOn)
      full.set(occ.machineId, occ);
  }
  return { full, ofPlan };
}

function fullLine(
  plan: PmScheduledPlan | undefined,
  occ: OccurrenceRow | undefined,
  kindDays: number | null,
  clock: { today: string; timeZone: string },
): PmSetupMachinePm[] {
  if (!plan && !occ) return [];
  const due = plan
    ? pmNextDue({ ...plan, createdAt: plan.createdAt.toISOString() }, clock.timeZone)
    : null;
  const next = due === null ? null : pmWorkingDayFrom(due < clock.today ? clock.today : due);
  const days = plan?.intervalDays ?? null;
  return [
    {
      ...{ typeId: null, active: true, offReason: null },
      ownDays: days === kindDays ? null : days,
      nextOn: occ?.plannedOn ?? next,
      planned: occ !== undefined,
    },
  ];
}

function typedLine(
  plan: MachineTypedPlan,
  occ: OccurrenceRow | undefined,
  clock: { today: string; timeZone: string },
): PmSetupMachinePm {
  const dated = plan.ownActive && !isCheckPlan(plan);
  return {
    typeId: plan.type.id,
    active: plan.ownActive,
    offReason: plan.offReason,
    ownDays: plan.intervalDays === plan.standard.intervalDays ? null : plan.intervalDays,
    nextOn: dated ? (occ?.plannedOn ?? nextDay(plan, undefined, clock)) : null,
    planned: dated && occ !== undefined,
  };
}

export async function pmSetupFor(
  env: PmEnv,
  actor: ActorContext,
  asked: string | undefined,
): Promise<PmSetupReply> {
  const { client, tenantId, today } = env;
  const kinds = await pmMachineKinds(client, tenantId);
  const category = asked ?? kinds[0]?.name ?? null;
  const machines = category === null ? [] : await machinesOfKind(client, tenantId, category);
  const ids = machines.map((machine) => machine.id);
  const { time_zone: timeZone } = await tenantInfo(client, tenantId);
  const kindPlan = category === null ? null : await categoryPmPlan(client, tenantId, category);
  const full = new Map(
    (await pmPlansForScheduling(client, tenantId)).map((plan) => [plan.machineId, plan]),
  );
  const typed = await typedPmPlans(client, tenantId, ids);
  const open = await openDates(env, ids, typed);
  const clock = { today, timeZone };
  return {
    today,
    category,
    kinds,
    full: kindPlan && {
      planId: kindPlan.id,
      intervalDays: kindPlan.intervalDays,
      standardMinutes: kindPlan.standardMinutes,
      checklist: kindPlan.checklist as never,
    },
    types: category === null ? [] : await pmTypesOfKind(client, category),
    machines: machines.map((machine) => ({
      ...machine,
      pms: [
        ...fullLine(
          full.get(machine.id),
          open.full.get(machine.id),
          kindPlan?.intervalDays ?? null,
          clock,
        ),
        ...typed
          .filter((plan) => plan.machineId === machine.id && !plan.onlyHere)
          .map((plan) => typedLine(plan, open.ofPlan.get(plan.id), clock)),
      ],
    })),
    canEditTypes: canSetPmTypes(actor),
  };
}

const UNKNOWN_MACHINE = refuse(404, 'not_found', 'Unknown machine', 'machineId');

/** A save that is refused half way: thrown, so the transaction takes back everything it had written. */
export class SetupRefused extends Error {
  constructor(readonly refusal: Refusal) {
    super('The PM setup was refused');
  }
}

type Reason = Parameters<typeof refuse>;
/** Refuses with the machine in front, so a save of forty machines says which one to look at. */
function stop(machine: { code: string }, ...[status, code, message, field]: Reason): never {
  throw new SetupRefused(refuse(status, code, `${machine.code}: ${message}`, field));
}

/** One machine of a save: what is asked, and its plan as it was before. */
interface Target {
  entry: Entry;
  machine: { id: string; code: string };
  plan: MachineTypedPlan | PmScheduledPlan;
}
const isTyped = (plan: Target['plan']): plan is MachineTypedPlan => plan.type !== null;

/** Takes a machine out of a type with its reason, or back in. */
async function saveSwitch(env: PmEnv, { entry, machine, plan }: Target): Promise<boolean> {
  const { active, offReason } = entry;
  if (!isTyped(plan)) {
    if (active === false)
      stop(machine, 422, 'validation', 'Every machine keeps its full PM', 'active');
    return false;
  }
  const now = active ?? plan.ownActive;
  if (!now && !(offReason ?? plan.offReason) && plan.ownActive)
    stop(machine, 422, 'validation', 'Say why this machine is left out', 'offReason');
  const reason = now ? null : (offReason ?? plan.offReason);
  if (now === plan.ownActive && reason === plan.offReason) return false;
  await saveMachineTypeChange(env.client, plan.id, { active: now, offReason: reason });
  await audit.record(env.client, {
    tenantId: env.tenantId,
    loginId: env.actor.loginId,
    supportGrantId: env.actor.supportGrantId,
    action: 'machine.pm_type',
    entity: 'machine',
    entityId: machine.id,
    before: { type: plan.type.name, active: plan.ownActive, offReason: plan.offReason },
    after: { type: plan.type.name, active: now, offReason: reason },
  });
  return true;
}

/** The day asked for, checked against the PM it is for; undefined when the save asks for none. */
function dayAsked({ entry, machine, plan }: Target, today: string, held?: string) {
  const { nextOn } = entry;
  if (nextOn === undefined) return undefined;
  if (isTyped(plan) && isCheckPlan(plan))
    stop(machine, 422, 'validation', 'A check has no planned date', 'nextOn');
  if (nextOn < today && held !== nextOn)
    stop(machine, 422, 'validation', 'The next date cannot be in the past', 'nextOn');
  return nextOn;
}

/** Moves a date as anybody moves one, so production is told when it knew the old day. */
async function moveDate(
  env: PmEnv,
  actor: ActorContext,
  at: { id: string; plannedOn: string; machine: Target['machine'] },
): Promise<void> {
  const { id, plannedOn, machine } = at;
  const moved = await runPmCommand(env.client, env, { id, command: 'move', plannedOn, actor });
  if (!isRefusal(moved)) return;
  const { error } = moved.body as { error: { code: Reason[1]; message: string } };
  stop(machine, moved.status, error.code, error.message, 'nextOn');
}

/** Moves the PM's first open date to the day asked for, or puts one there. */
async function saveDay(
  env: PmEnv,
  actor: ActorContext,
  target: Target,
  open: OpenDates,
): Promise<boolean> {
  const { machine, plan } = target;
  const held = isTyped(plan) ? open.ofPlan.get(plan.id) : open.full.get(machine.id);
  const plannedOn = dayAsked(target, env.today, held?.plannedOn);
  if (plannedOn === undefined) return false;
  const planId = isTyped(plan)
    ? plan.id
    : await startFullPm(env.client, env.tenantId, plan, plannedOn);
  if (held?.plannedOn === plannedOn) return false;
  if (held) await moveDate(env, actor, { id: held.id, plannedOn, machine });
  else if (
    !(await addDate(env, { planId, machineId: machine.id, plannedOn, agreed: isDirect(plan) }))
  )
    stop(machine, 409, 'conflict', 'It already has a PM date on that day', 'nextOn');
  return true;
}

/** The machines a save names, each with its plan of this PM. */
async function targetsOf(env: PmEnv, typeId: string, entries: readonly Entry[]): Promise<Target[]> {
  const { client, tenantId } = env;
  const ids = [...new Set(entries.map((entry) => entry.machineId))];
  const machines = new Map((await machinesByIds(client, tenantId, ids)).map((m) => [m.id, m]));
  const plans =
    typeId === PM_SETUP_FULL
      ? await pmPlansForScheduling(client, tenantId)
      : (await typedPmPlans(client, tenantId, ids)).filter((plan) => plan.type.id === typeId);
  const planOf = new Map<string, Target['plan']>(plans.map((plan) => [plan.machineId, plan]));
  return entries.map((entry) => {
    const machine = machines.get(entry.machineId);
    if (!machine) throw new SetupRefused(UNKNOWN_MACHINE);
    const plan = planOf.get(entry.machineId);
    return plan
      ? { entry, machine, plan }
      : stop(machine, 404, 'not_found', 'This machine has no such PM', 'typeId');
  });
}

/**
 * One save of one PM on many machines, all or none: first who has it, then the nightly planner (so a machine just taken
 * in has its date and one left out has lost it), then the days asked for. Throws `SetupRefused`.
 */
export async function savePmSetup(
  env: PmEnv,
  actor: ActorContext,
  typeId: string,
  body: PmSetupPut,
): Promise<{ changed: number }> {
  await lockPmSchedule(env.client, env.tenantId);
  const targets = await targetsOf(env, typeId, body.machines);
  const changed = new Set<string>();
  for (const target of targets) if (await saveSwitch(env, target)) changed.add(target.machine.id);
  if (typeId !== PM_SETUP_FULL) await planTypeDates(env);
  const ids = targets.map(({ machine }) => machine.id);
  const open = await openDates(env, ids, await typedPmPlans(env.client, env.tenantId, ids));
  for (const target of targets)
    if (await saveDay(env, actor, target, open)) changed.add(target.machine.id);
  return { changed: changed.size };
}

const FORBIDDEN = refuse(403, 'forbidden', 'You do not have permission for this action');

type Planner = { ctx: NonNullable<Awaited<ReturnType<typeof requireAuth>>>; actor: ActorContext };

/** Who is asking, when the login plans PMs; else the refusal is sent. Asked before the request's own fields are read. */
async function plannerOf(
  config: AppConfig,
  request: FastifyRequest,
  reply: FastifyReply,
): Promise<Planner | undefined> {
  const ctx = await requireAuth(config.pool, request, reply);
  if (!ctx) return undefined;
  const actor = pmActor(ctx);
  if (canPlanPm(actor)) return { ctx, actor };
  send(reply, FORBIDDEN);
  return undefined;
}

/** Runs the work in the plant's transaction; a refused save rolls all of it back. */
async function run(
  config: AppConfig,
  { ctx, actor }: Planner,
  reply: FastifyReply,
  work: (env: PmEnv, actor: ActorContext) => Promise<object>,
): Promise<void> {
  try {
    const body = await withTenant(config.pool, ctx.tenantId, async (client) =>
      work(
        await pmEnv(client, {
          tenantId: ctx.tenantId,
          now: new Date(),
          boss: config.jobBoss ?? null,
          actor: {
            loginId: ctx.loginId,
            personId: ctx.personId,
            supportGrantId: ctx.supportGrantId,
          },
        }),
        actor,
      ),
    );
    reply.send(body);
  } catch (error) {
    if (!(error instanceof SetupRefused)) throw error;
    send(reply, error.refusal);
  }
}

export function registerPmSetupRoutes(app: FastifyInstance, config: AppConfig): void {
  const PATH = '/api/v1/pm/setup';
  app.get(PATH, contract({ query: pmSetupQuerySchema }), async (request, reply) => {
    const planner = await plannerOf(config, request, reply);
    const query = planner && parsed(pmSetupQuerySchema, request.query, reply);
    if (query)
      await run(config, planner, reply, (env, actor) => pmSetupFor(env, actor, query.category));
  });
  app.put(`${PATH}/:typeId`, contract({ body: pmSetupPutSchema }), async (request, reply) => {
    const planner = await plannerOf(config, request, reply);
    if (!planner) return;
    const { typeId } = request.params as { typeId: string };
    if (typeId !== PM_SETUP_FULL && !idOrNotFound(reply, typeId, 'PM type')) return;
    const body = parsed(pmSetupPutSchema, request.body, reply);
    if (body)
      await run(config, planner, reply, (env, actor) => savePmSetup(env, actor, typeId, body));
  });
}
