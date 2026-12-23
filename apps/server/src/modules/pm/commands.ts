import type { PoolClient } from 'pg';
import type { ActorContext } from '@uptimo/domain';
import { canAnswerPm, canPlanPm, canStartPm, type PmAction } from '@uptimo/domain/pm-lifecycle';
import type { PmOccurrenceCommand } from '@uptimo/shared';
import { refuse, type Refusal } from '../../kernel/index.js';
import { machinesByIds, pmPlanForMachine, pmPlansByIds, typedPmPlans } from '../plant/index.js';
import { lockPmSchedule, pmTicketFacts } from '../tickets/index.js';
import { auditPm, isDirect, isRefusal, movePm, SYSTEM, toleranceOf, type PmEnv } from './core.js';
import { tellAssigned, tellMaintenance, tellProductionMoved } from './notices.js';
import { assignmentsOf } from './repo/assignments.js';
import { insertOccurrence, occurrenceById, type OccurrenceRow } from './repo/occurrences.js';
import { startPm } from './start.js';
import { isCheckPlan } from './type-dates.js';
import { settleWithTicket } from './ticket-listener.js';

export const FORBIDDEN = refuse(403, 'forbidden', 'You do not have permission for this action');
export const UNKNOWN = refuse(404, 'not_found', 'Unknown PM date', 'id');

const ACTION: Record<PmOccurrenceCommand, PmAction> = {
  confirm: 'confirm',
  'propose-date': 'propose_date',
  move: 'move',
  lock: 'lock',
  unlock: 'unlock',
  start: 'start',
  cancel: 'cancel',
};

/**
 * Who may make each move: production answers, maintenance plans, and a technician may start (ADR 0095). The
 * maintenance head may confirm a date too (Bhaven PM12, ADR 0276 rule 7); another date is production's to propose,
 * as maintenance moves a date instead.
 */
function allowed(command: PmOccurrenceCommand, actor: ActorContext, cell: string | null): boolean {
  if (command === 'confirm') return canAnswerPm(actor, cell) || canPlanPm(actor);
  if (command === 'propose-date') return canAnswerPm(actor, cell);
  if (command === 'start') return canStartPm(actor);
  return canPlanPm(actor);
}

/** The messages a person's move sends, after the move is stored. */
async function tellAfter(
  client: PoolClient,
  env: PmEnv,
  command: PmOccurrenceCommand,
  moved: { before: OccurrenceRow; after: OccurrenceRow; cell: string | null; direct: boolean },
): Promise<void> {
  const { before, after, cell } = moved;
  if (command === 'confirm') await tellMaintenance(client, env, after, 'pm.confirmed');
  if (command === 'propose-date') await tellMaintenance(client, env, after, 'pm.date_proposed');
  // Production is told of a move only when it knew the old date; a date nobody was asked about just moves.
  if (command === 'move' && !moved.direct && (before.notifiedAt || before.confirmedAt))
    await tellProductionMoved(client, env, after, cell);
  // A start from confirmed is the lock as well, so the people planned on the date hear of it the same way.
  if (command === 'lock' || (command === 'start' && before.state === 'confirmed')) {
    const people = await assignmentsOf(client, env.tenantId, [after.id]);
    await tellAssigned(
      client,
      env,
      after,
      people.map((a) => a.personId),
    );
  }
}

export interface PmCommand {
  id: string;
  command: PmOccurrenceCommand;
  actor: ActorContext;
  plannedOn?: string;
  reason?: string;
}

/**
 * The date as its job leaves it. A job's close or cancel moves its date in the same transaction, but a fault there
 * never stops the ticket write (ADR 0095 point 8), so a date can still hold a job that has ended. It is settled
 * here, as the daily run would, before the person's move is judged; the entry is the system's, not the person's.
 */
async function settled(client: PoolClient, env: PmEnv, occ: OccurrenceRow): Promise<OccurrenceRow> {
  if (occ.state !== 'locked' || !occ.ticketId) return occ;
  const ticket = (await pmTicketFacts(client, env.tenantId, [occ.ticketId])).get(occ.ticketId);
  const moved = await settleWithTicket(client, { ...env, actor: SYSTEM }, occ, ticket);
  return moved ? ((await occurrenceById(client, env.tenantId, occ.id, 'update')) ?? occ) : occ;
}

/**
 * One move a person makes on one date, in the caller's tenant transaction: the row is locked, the role (and for a
 * supervisor the cell) is checked against the machine, the lifecycle rule is asked, and the move is stored with its
 * audit entry and its messages. A refused move has written nothing of its own.
 */
export async function runPmCommand(
  client: PoolClient,
  env: PmEnv,
  input: PmCommand,
): Promise<OccurrenceRow | Refusal> {
  // A start may raise a job: the plant's PM schedule lock comes before the date's row, as in the daily run.
  if (input.command === 'start') await lockPmSchedule(client, env.tenantId);
  const stored = await occurrenceById(client, env.tenantId, input.id, 'update');
  if (!stored) return UNKNOWN;
  const machine = (await machinesByIds(client, env.tenantId, [stored.machineId]))[0];
  const cell = machine?.cell ?? null;
  if (!allowed(input.command, input.actor, cell)) return FORBIDDEN;
  const occ = await settled(client, env, stored);
  const plan = (await pmPlansByIds(client, env.tenantId, [occ.planId])).get(occ.planId);
  const moved =
    input.command === 'start'
      ? await startPm(env, occ, plan, { byJob: false, reason: input.reason })
      : await movePm(env, occ, ACTION[input.command], {
          toleranceDays: toleranceOf(plan),
          newDate: input.plannedOn,
          direct: isDirect(plan),
          reason: input.reason,
        });
  if (isRefusal(moved)) return moved;
  await tellAfter(client, env, input.command, {
    before: occ,
    after: moved,
    cell,
    direct: isDirect(plan),
  });
  return moved;
}

/** The plan a new date is a date of: the PM type asked for (a job, not a check: ADR 0278), else the full PM. */
async function planFor(
  client: PoolClient,
  tenantId: string,
  input: { machineId: string; typeId?: string },
) {
  if (!input.typeId) return pmPlanForMachine(client, tenantId, input.machineId);
  const typed = await typedPmPlans(client, tenantId, [input.machineId]);
  return typed.find((p) => p.active && p.type.id === input.typeId && !isCheckPlan(p)) ?? null;
}

/**
 * Maintenance adds one date by hand: the machine's effective plan, the day, state `proposed` (locked at once for a PM
 * type production is not asked about). The daily run sends production its notice once the day is inside the window.
 */
export async function createPmOccurrence(
  client: PoolClient,
  env: PmEnv,
  input: { machineId: string; plannedOn: string; typeId?: string; reason?: string },
): Promise<OccurrenceRow | Refusal> {
  const machine = (await machinesByIds(client, env.tenantId, [input.machineId]))[0];
  if (!machine) return refuse(404, 'not_found', 'Unknown machine', 'machineId');
  if (machine.status === 'scrapped')
    return refuse(422, 'validation', 'Machine is scrapped', 'machineId');
  if (input.plannedOn < env.today)
    return refuse(422, 'validation', 'The date cannot be in the past', 'plannedOn');
  const plan = await planFor(client, env.tenantId, input);
  if (!plan)
    return input.typeId
      ? refuse(422, 'validation', 'This machine does not have that PM type', 'typeId')
      : refuse(422, 'validation', 'This machine has no PM plan', 'machineId');
  const created = await insertOccurrence(client, env.tenantId, {
    planId: plan.id,
    machineId: input.machineId,
    plannedOn: input.plannedOn,
    source: 'manual',
    agreed: isDirect(plan),
  });
  if (!created)
    return refuse(409, 'conflict', 'This machine already has a PM date on that day', 'plannedOn');
  await auditPm(client, env, {
    id: created.id,
    action: 'create',
    before: null,
    after: { state: created.state, plannedOn: created.plannedOn, source: created.source },
    reason: input.reason,
  });
  return created;
}
