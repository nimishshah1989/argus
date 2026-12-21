import type { PoolClient } from 'pg';
import {
  ROSTER_RULES_SETTING,
  ROSTER_SHIFTS_SETTING,
  type PlannerPerson,
  type PlannerPersonUpdate,
  type PlannerPosition,
  type RosterRules,
  type RosterShifts,
} from '@uptimo/shared';
import { refuse, type Refusal } from '../../kernel/index.js';
import { employeeCodeTaken, updateRosterPerson } from '../identity/index.js';
import { audit } from '../ops/index.js';
import { upsertSetting } from '../plant/index.js';
import { loadBoard, plannerSettings } from './board.js';
import type { Actor } from './changes.js';
import {
  deletePlacementsOfPosition,
  insertPosition,
  lockBoard,
  positionById,
  selectPlacements,
  updatePosition,
} from './repo.js';

type Db = Pick<PoolClient, 'query'>;
type Outcome<T> = Refusal | { status: 200 | 201; body: T };
type PositionFields = Omit<PlannerPosition, 'id'>;

const record = (
  actor: Actor,
  action: string,
  on: { entity: string; id: string | null },
  change: { before: unknown; after: unknown },
) => ({
  tenantId: actor.tenantId,
  loginId: actor.loginId,
  supportGrantId: actor.supportGrantId,
  action,
  entity: on.entity,
  entityId: on.id,
  ...change,
});

/** A position's machine must be one of the plant's own, and its requirement may only name the plant's shifts. */
async function positionProblem(
  tx: Db,
  tenantId: string,
  fields: Partial<PositionFields>,
): Promise<Refusal | null> {
  const loaded = await loadBoard(tx, tenantId);
  if (fields.machineId && !loaded.machines.some((m) => m.id === fields.machineId))
    return refuse(422, 'validation', 'Unknown machine', 'machineId');
  const codes = new Set(loaded.shifts.map((s) => s.code));
  const stray = Object.keys(fields.required ?? {}).find((code) => !codes.has(code));
  if (stray) return refuse(422, 'validation', `Unknown shift ${stray}`, 'required');
  return null;
}

export async function createPosition(
  tx: Db,
  actor: Actor,
  fields: PositionFields,
): Promise<Outcome<PlannerPosition>> {
  await lockBoard(tx, actor.tenantId);
  const problem = await positionProblem(tx, actor.tenantId, fields);
  if (problem) return problem;
  const made = await insertPosition(tx, actor.tenantId, fields);
  await audit.record(
    tx,
    record(
      actor,
      'roster.position_create',
      { entity: 'position', id: made.id },
      { before: null, after: made },
    ),
  );
  return { status: 201, body: made };
}

/**
 * Changes a position. Switching one off takes its people off the board in the same step, so nobody stays placed on a
 * position that is no longer planned (the board would count them as double booked without showing where).
 */
export async function changePosition(
  tx: Db,
  actor: Actor,
  id: string,
  fields: Partial<PositionFields>,
): Promise<Outcome<PlannerPosition>> {
  await lockBoard(tx, actor.tenantId);
  const before = await positionById(tx, actor.tenantId, id);
  if (!before) return refuse(404, 'not_found', 'Unknown position', 'id');
  const problem = await positionProblem(tx, actor.tenantId, fields);
  if (problem) return problem;
  const after = await updatePosition(tx, actor.tenantId, id, fields);
  const cleared =
    before.active && !after.active ? await deletePlacementsOfPosition(tx, actor.tenantId, id) : 0;
  await audit.record(
    tx,
    record(
      actor,
      'roster.position_update',
      { entity: 'position', id },
      { before, after: { ...after, placementsCleared: cleared } },
    ),
  );
  return { status: 200, body: after };
}

/** A person may keep standing where they stand only if the new details still allow every pair of their positions. */
async function stillStands(tx: Db, tenantId: string, personId: string): Promise<boolean> {
  const placements = (await selectPlacements(tx, tenantId)).filter((p) => p.personId === personId);
  const perShift = new Map<string, number>();
  for (const p of placements) perShift.set(p.shiftCode, (perShift.get(p.shiftCode) ?? 0) + 1);
  return [...perShift.values()].every((n) => n < 2);
}

/**
 * The planner's details of a person; the audit line holds the changed details only, never the name. Taking back "runs two machines" from someone who stands on two positions in a
 * shift is refused: the database would hold a double booking it can no longer explain.
 */
export async function changePerson(
  tx: Db,
  actor: Actor,
  personId: string,
  fields: PlannerPersonUpdate,
): Promise<Outcome<PlannerPerson>> {
  await lockBoard(tx, actor.tenantId);
  const { shifts } = await plannerSettings(tx, actor.tenantId);
  if (fields.fixedShift && !shifts.some((s) => s.code === fields.fixedShift))
    return refuse(422, 'validation', `Unknown shift ${fields.fixedShift}`, 'fixedShift');
  const now = (await loadBoard(tx, actor.tenantId)).people.find((p) => p.id === personId);
  const narrower =
    now !== undefined &&
    fields.twoMachines !== undefined &&
    fields.twoMachines !== now.twoMachines &&
    fields.twoMachines !== 'long';
  if (narrower && !(await stillStands(tx, actor.tenantId, personId)))
    return refuse(
      409,
      'conflict',
      'This person stands on two positions in one shift. Take them off one first.',
      'twoMachines',
    );
  if (
    fields.employeeCode &&
    (await employeeCodeTaken(tx, actor.tenantId, fields.employeeCode, personId))
  )
    return refuse(409, 'conflict', 'Another person already has this employee code', 'employeeCode');
  const changed = await updateRosterPerson(tx, actor.tenantId, personId, fields);
  if (!changed) return refuse(404, 'not_found', 'Unknown person', 'id');
  const keys = Object.keys(fields) as (keyof PlannerPersonUpdate)[];
  const only = (p: PlannerPerson) => Object.fromEntries(keys.map((k) => [k, p[k]]));
  await audit.record(
    tx,
    record(
      actor,
      'roster.person_update',
      { entity: 'person', id: personId },
      { before: only(changed.before), after: only(changed.after) },
    ),
  );
  return { status: 200, body: changed.after };
}

/** Shifts cannot lose a code that the board or a position still uses. */
async function shiftProblem(
  tx: Db,
  tenantId: string,
  shifts: RosterShifts,
): Promise<Refusal | null> {
  const codes = new Set(shifts.map((s) => s.code));
  const { shifts: now, positions, people, placements } = await loadBoard(tx, tenantId);
  // Only a code the plant has today can be taken away: the first save of shifts removes nothing.
  const had = new Set(now.map((s) => s.code));
  const gone = (code: string) => had.has(code) && !codes.has(code);
  const placed = placements.find((p) => gone(p.shiftCode));
  const required = positions.find((p) =>
    Object.entries(p.required).some(([c, n]) => n > 0 && gone(c)),
  );
  const fixed = people.find((p) => p.fixedShift !== null && gone(p.fixedShift));
  const why = placed
    ? `Shift ${placed.shiftCode} still has people placed. Take them off first.`
    : required
      ? `A position still needs people in a shift that would go (${required.label}). Change its requirement first.`
      : fixed
        ? `A person is fixed to a shift that would go (${fixed.name}). Change that first.`
        : null;
  if (why) return refuse(409, 'conflict', why, 'shifts');
  return null;
}

export async function saveSettings(
  tx: Db,
  actor: Actor,
  next: { shifts?: RosterShifts; rules?: RosterRules },
): Promise<Outcome<{ ok: true }>> {
  await lockBoard(tx, actor.tenantId);
  const before = await plannerSettings(tx, actor.tenantId);
  if (next.shifts) {
    const problem = await shiftProblem(tx, actor.tenantId, next.shifts);
    if (problem) return problem;
    await upsertSetting(tx, actor.tenantId, ROSTER_SHIFTS_SETTING, next.shifts);
  }
  if (next.rules) await upsertSetting(tx, actor.tenantId, ROSTER_RULES_SETTING, next.rules);
  await audit.record(
    tx,
    record(
      actor,
      'roster.settings',
      { entity: 'setting', id: null },
      { before, after: { ...before, ...next } },
    ),
  );
  return { status: 200, body: { ok: true } };
}
