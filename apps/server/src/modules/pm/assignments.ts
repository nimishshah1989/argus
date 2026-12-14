import type { PoolClient } from 'pg';
import type { PmAssignmentInput } from '@uptimo/shared';
import { refuse, type Refusal } from '../../kernel/index.js';
import { activePeople } from '../identity/index.js';
import { auditPm, type PmEnv } from './core.js';
import { tellAssigned } from './notices.js';
import { rosterAvailability } from './ports.js';
import {
  assignmentsOf,
  busyElsewhere,
  lockAssignmentDay,
  replaceAssignments,
} from './repo/assignments.js';
import type { OccurrenceRow } from './repo/occurrences.js';

const FIELD = 'assignments';

/** Why this list cannot go on this date, or null. Nothing is written before every check has passed. */
async function listProblem(
  client: PoolClient,
  env: PmEnv,
  occ: OccurrenceRow,
  list: readonly PmAssignmentInput[],
): Promise<Refusal | null> {
  if (occ.state !== 'confirmed' && occ.state !== 'locked')
    return refuse(409, 'conflict', 'People can be put on a PM once production has confirmed it');
  if (occ.ticketId)
    return refuse(409, 'conflict', 'This PM has its job open; the people on it are the job’s crew');
  const personIds = list.map((a) => a.personId);
  const active = new Set((await activePeople(client, env.tenantId)).map((person) => person.id));
  if (personIds.some((id) => !active.has(id)))
    return refuse(422, 'validation', 'Unknown person, or one who is switched off', FIELD);
  const busy = await busyElsewhere(client, env.tenantId, {
    occurrenceId: occ.id,
    day: occ.plannedOn,
    personIds,
  });
  if (busy.length > 0)
    return refuse(409, 'conflict', 'A person is already on another PM that day', FIELD);
  if (personIds.length === 0) return null;
  const roster = await rosterAvailability(client, env.tenantId, {
    from: occ.plannedOn,
    to: occ.plannedOn,
    personIds,
  });
  const away = roster.some((row) => !row.available && personIds.includes(row.personId));
  return away
    ? refuse(409, 'conflict', 'A person is not available that day on the roster', FIELD)
    : null;
}

/**
 * Replaces the people planned on one date (the caller holds the row's lock). Allowed once the date is confirmed
 * and until its job is raised. A person cannot be on two PMs of one day, and the roster is asked whether each is
 * free. The change is one audit entry with the list before and after; on a locked date the people newly added are
 * told.
 */
export async function setAssignments(
  env: PmEnv,
  occ: OccurrenceRow,
  list: readonly PmAssignmentInput[],
  reason?: string,
): Promise<Refusal | null> {
  const { client } = env;
  await lockAssignmentDay(client, env.tenantId, occ.plannedOn);
  const problem = await listProblem(client, env, occ, list);
  if (problem) return problem;
  const before = (await assignmentsOf(client, env.tenantId, [occ.id])).map((a) => ({
    personId: a.personId,
    role: a.role,
  }));
  await replaceAssignments(client, env.tenantId, occ.id, list);
  await auditPm(client, env, {
    id: occ.id,
    action: 'assign',
    before: { assignments: before },
    after: { assignments: list },
    reason,
  });
  if (occ.state === 'locked')
    await tellAssigned(
      client,
      env,
      occ,
      list.map((a) => a.personId),
    );
  return null;
}
