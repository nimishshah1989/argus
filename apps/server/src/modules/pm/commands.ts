import type { PoolClient } from 'pg';
import type { ActorContext } from '@uptimo/domain';
import { canAnswerPm, canPlanPm, canStartPm, type PmAction } from '@uptimo/domain/pm-lifecycle';
import type { PmOccurrenceCommand } from '@uptimo/shared';
import { refuse, type Refusal } from '../../kernel/index.js';
import { machinesByIds, pmPlanForMachine, pmPlansByIds } from '../plant/index.js';
import { auditPm, isRefusal, movePm, toleranceOf, type PmEnv } from './core.js';
import { tellAssigned, tellMaintenance, tellProductionMoved } from './notices.js';
import { assignmentsOf } from './repo/assignments.js';
import { insertOccurrence, occurrenceById, type OccurrenceRow } from './repo/occurrences.js';
import { startPm } from './start.js';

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

/** Who may make each move: production answers, maintenance plans, and a technician may start (ADR 0095). */
function allowed(command: PmOccurrenceCommand, actor: ActorContext, cell: string | null): boolean {
  if (command === 'confirm' || command === 'propose-date') return canAnswerPm(actor, cell);
  if (command === 'start') return canStartPm(actor);
  return canPlanPm(actor);
}

/** The messages a person's move sends, after the move is stored. */
async function tellAfter(
  client: PoolClient,
  env: PmEnv,
  command: PmOccurrenceCommand,
  moved: { before: OccurrenceRow; after: OccurrenceRow; cell: string | null },
): Promise<void> {
  const { before, after, cell } = moved;
  if (command === 'confirm') await tellMaintenance(client, env, after, 'pm.confirmed');
  if (command === 'propose-date') await tellMaintenance(client, env, after, 'pm.date_proposed');
  // Production is told of a move only when it knew the old date; a date nobody was asked about just moves.
  if (command === 'move' && (before.notifiedAt || before.confirmedAt))
    await tellProductionMoved(client, env, after, cell);
  if (command === 'lock') {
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
 * One move a person makes on one date, in the caller's tenant transaction: the row is locked, the role (and for a
 * supervisor the cell) is checked against the machine, the lifecycle rule is asked, and the move is stored with its
 * audit entry and its messages. A refusal has written nothing.
 */
export async function runPmCommand(
  client: PoolClient,
  env: PmEnv,
  input: PmCommand,
): Promise<OccurrenceRow | Refusal> {
  const occ = await occurrenceById(client, env.tenantId, input.id, 'update');
  if (!occ) return UNKNOWN;
  const machine = (await machinesByIds(client, env.tenantId, [occ.machineId]))[0];
  const cell = machine?.cell ?? null;
  if (!allowed(input.command, input.actor, cell)) return FORBIDDEN;
  const plan = (await pmPlansByIds(client, env.tenantId, [occ.planId])).get(occ.planId);
  const moved =
    input.command === 'start'
      ? await startPm(env, occ, plan, { byJob: false, reason: input.reason })
      : await movePm(env, occ, ACTION[input.command], {
          toleranceDays: toleranceOf(plan),
          newDate: input.plannedOn,
          reason: input.reason,
        });
  if (isRefusal(moved)) return moved;
  await tellAfter(client, env, input.command, { before: occ, after: moved, cell });
  return moved;
}

/**
 * Maintenance adds one date by hand: the machine's effective plan, the day, state `proposed`. The daily run sends
 * production its notice once the day is inside the notice window.
 */
export async function createPmOccurrence(
  client: PoolClient,
  env: PmEnv,
  input: { machineId: string; plannedOn: string; reason?: string },
): Promise<OccurrenceRow | Refusal> {
  const machine = (await machinesByIds(client, env.tenantId, [input.machineId]))[0];
  if (!machine) return refuse(404, 'not_found', 'Unknown machine', 'machineId');
  if (machine.status === 'scrapped')
    return refuse(422, 'validation', 'Machine is scrapped', 'machineId');
  if (input.plannedOn < env.today)
    return refuse(422, 'validation', 'The date cannot be in the past', 'plannedOn');
  const plan = await pmPlanForMachine(client, env.tenantId, input.machineId);
  if (!plan) return refuse(422, 'validation', 'This machine has no PM plan', 'machineId');
  const created = await insertOccurrence(client, env.tenantId, {
    planId: plan.id,
    machineId: input.machineId,
    plannedOn: input.plannedOn,
    source: 'manual',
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
