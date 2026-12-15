import type { PoolClient } from 'pg';
import { fingerprint, type RosterBoard } from '@uptimo/domain/roster';
import {
  ROSTER_RULES_DEFAULT,
  ROSTER_RULES_SETTING,
  ROSTER_SHIFTS_SETTING,
  rosterRulesSchema,
  rosterShiftsSchema,
  type PlannerMachine,
  type PlannerPerson,
  type PlannerPosition,
  type RosterRules,
  type RosterShifts,
} from '@uptimo/shared';
import { rosterPeople } from '../identity/index.js';
import { rosterMachines, setting } from '../plant/index.js';
import { selectPlacements, selectPositions, type StoredPlacement } from './repo.js';

type Db = Pick<PoolClient, 'query'>;

/** The whole planner of one plant as stored, and as the domain's board. */
export interface LoadedBoard {
  shifts: RosterShifts | [];
  rules: RosterRules;
  machines: PlannerMachine[];
  positions: PlannerPosition[];
  people: PlannerPerson[];
  placements: StoredPlacement[];
  board: RosterBoard;
  fingerprint: string;
}

/** A setting nobody has saved yet, or one an older version wrote in another shape, reads as its default. */
export async function plannerSettings(
  tx: Db,
  tenantId: string,
): Promise<{ shifts: RosterShifts | []; rules: RosterRules }> {
  const shifts = rosterShiftsSchema.safeParse(await setting(tx, tenantId, ROSTER_SHIFTS_SETTING));
  const rules = rosterRulesSchema.safeParse(await setting(tx, tenantId, ROSTER_RULES_SETTING));
  return {
    shifts: shifts.success ? shifts.data : [],
    rules: rules.success ? rules.data : ROSTER_RULES_DEFAULT,
  };
}

export async function loadBoard(tx: Db, tenantId: string): Promise<LoadedBoard> {
  const { shifts, rules } = await plannerSettings(tx, tenantId);
  const machines = await rosterMachines(tx, tenantId, rules.staffedSegments);
  const positions = await selectPositions(tx, tenantId);
  const people = await rosterPeople(tx, tenantId);
  const placements = await selectPlacements(tx, tenantId);
  const board: RosterBoard = {
    shifts,
    machines,
    positions,
    people,
    placements,
    staffRoles: rules.staffRoles,
  };
  return {
    shifts,
    rules,
    machines,
    positions,
    people,
    placements,
    board,
    fingerprint: fingerprint(placements),
  };
}
