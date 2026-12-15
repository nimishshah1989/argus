import type { PoolClient } from 'pg';
import { planMetrics, coveredPercent, indexBoard, type RosterBoard } from '@uptimo/domain/roster';
import {
  planSummarySchema,
  snapshotPlacementsSchema,
  type PlanSummary,
  type PlannerChangesReply,
  type PlannerPlan,
  type SnapshotPlacement,
} from '@uptimo/shared';
import { refuse, type Refusal } from '../../kernel/index.js';
import { rosterNames } from '../identity/index.js';
import { audit } from '../ops/index.js';
import { loadBoard, type LoadedBoard } from './board.js';
import { changeBoard, type Actor } from './changes.js';
import {
  approvePlan,
  deletePlan,
  insertPlan,
  lockedPlanOverlapping,
  planById,
  selectPlans,
  setPlanLock,
  type PlanRow,
} from './repo/plans.js';
import { lockBoard } from './repo.js';

type Db = Pick<PoolClient, 'query'>;
type Outcome<T> = Refusal | { status: 200; body: T };

const iso = (d: Date | null): string | null => (d ? d.toISOString() : null);

/** Stored plans as the contract carries them, with the names of who saved, approved and locked each. A summary an
 * older version wrote in another shape reads as none. */
export async function wirePlans(
  tx: Db,
  tenantId: string,
  rows: readonly PlanRow[],
): Promise<PlannerPlan[]> {
  const ids = rows.flatMap((r) => [r.takenById, r.approvedById, r.lockedById]);
  const names = await rosterNames(tx, tenantId, [...new Set(ids.filter((id) => id !== null))]);
  const name = (id: string | null) => (id ? (names.get(id) ?? null) : null);
  return rows.map((row) => {
    const summary = planSummarySchema.safeParse(row.summary);
    return {
      id: row.id,
      name: row.name,
      createdAt: row.createdAt.toISOString(),
      takenBy: name(row.takenById),
      summary: summary.success ? summary.data : null,
      approvedBy: name(row.approvedById),
      approvedAt: iso(row.approvedAt),
      validFrom: row.validFrom,
      validTo: row.validTo,
      lockedBy: name(row.lockedById),
      lockedAt: iso(row.lockedAt),
    };
  });
}

export async function wirePlan(tx: Db, tenantId: string, row: PlanRow): Promise<PlannerPlan> {
  return (await wirePlans(tx, tenantId, [row]))[0]!;
}

export const placementsOf = (stored: unknown): SnapshotPlacement[] => {
  const parsed = snapshotPlacementsSchema.safeParse(stored);
  return parsed.success ? parsed.data : [];
};

/** The planner's own totals of the board as it stands, with the mark that says "the board is still this plan". */
export function summaryOf(loaded: LoadedBoard): PlanSummary {
  const m = planMetrics(loaded.board);
  const placedByShift: Record<string, number> = {};
  for (const p of loaded.placements)
    placedByShift[p.shiftCode] = (placedByShift[p.shiftCode] ?? 0) + 1;
  return {
    need: m.hours.need,
    planned: m.hours.planned,
    vacant: m.hours.vacant,
    coveredPercent: coveredPercent(m.hours),
    people: m.people,
    placedByShift,
    fingerprint: loaded.fingerprint,
  };
}

export async function listPlans(tx: Db, tenantId: string): Promise<PlannerPlan[]> {
  return wirePlans(tx, tenantId, await selectPlans(tx, tenantId));
}

const unknownPlan = (): Refusal => refuse(404, 'not_found', 'Unknown plan', 'id');

async function reread(tx: Db, tenantId: string, id: string): Promise<Outcome<PlannerPlan>> {
  const row = await planById(tx, tenantId, id);
  return row ? { status: 200, body: await wirePlan(tx, tenantId, row) } : unknownPlan();
}

export interface SavePlan {
  name: string;
  approve: boolean;
  validFrom: string | null;
  validTo: string | null;
}

/** Saves the board as it stands. The snapshot holds ids only, so a later erasure leaves no name behind in it. */
export async function savePlan(
  tx: Db,
  actor: Actor & { personId: string | null },
  plan: SavePlan,
): Promise<Outcome<PlannerPlan>> {
  await lockBoard(tx, actor.tenantId);
  const loaded = await loadBoard(tx, actor.tenantId);
  const summary = summaryOf(loaded);
  const id = await insertPlan(tx, actor.tenantId, {
    name: plan.name,
    placements: loaded.placements.map(({ positionId, shiftCode, personId, hours }) => ({
      positionId,
      shiftCode,
      personId,
      hours,
    })),
    summary,
    takenBy: actor.personId,
    approvedBy: plan.approve ? actor.personId : null,
    validFrom: plan.validFrom,
    validTo: plan.validTo,
  });
  await audit.record(tx, {
    tenantId: actor.tenantId,
    loginId: actor.loginId,
    supportGrantId: actor.supportGrantId,
    action: plan.approve ? 'roster.plan_approve' : 'roster.plan_save',
    entity: 'plan_snapshot',
    entityId: id,
    before: null,
    after: { name: plan.name, validFrom: plan.validFrom, validTo: plan.validTo, ...summary },
  });
  return reread(tx, actor.tenantId, id);
}

export async function removePlan(tx: Db, actor: Actor, id: string): Promise<Outcome<{ ok: true }>> {
  await lockBoard(tx, actor.tenantId);
  const row = await planById(tx, actor.tenantId, id);
  if (!row) return unknownPlan();
  if (row.lockedAt) return refuse(409, 'conflict', 'This plan is locked. Unlock it first.');
  await deletePlan(tx, actor.tenantId, id);
  await audit.record(tx, {
    tenantId: actor.tenantId,
    loginId: actor.loginId,
    supportGrantId: actor.supportGrantId,
    action: 'roster.plan_delete',
    entity: 'plan_snapshot',
    entityId: id,
    before: { name: row.name, approved: row.approvedAt !== null },
    after: null,
  });
  return { status: 200, body: { ok: true } };
}

/** The placements of a saved plan the board can still take: the position is on and the person has not left. */
export function stillPlaceable(
  board: RosterBoard,
  placements: readonly SnapshotPlacement[],
): SnapshotPlacement[] {
  const ix = indexBoard(board, []);
  return placements.filter(
    (p) =>
      ix.position.get(p.positionId)?.active === true &&
      ix.person.get(p.personId)?.active === true &&
      ix.spans.some((s) => s.code === p.shiftCode),
  );
}

/** Puts a saved plan back on the board, as one change that can be undone. What can no longer stand is left out. */
export async function loadPlan(
  tx: Db,
  actor: Actor,
  id: string,
): Promise<Outcome<PlannerChangesReply>> {
  await lockBoard(tx, actor.tenantId);
  const row = await planById(tx, actor.tenantId, id);
  if (!row) return unknownPlan();
  const loaded = await loadBoard(tx, actor.tenantId);
  // A saved plan that cannot be read is refused, never loaded as an empty plan that clears the board.
  const stored = snapshotPlacementsSchema.safeParse(row.placements);
  if (!stored.success)
    return refuse(
      422,
      'validation',
      'This saved plan cannot be read, so the board was left as it is',
      'id',
    );
  const wanted = stored.data;
  const placements = stillPlaceable(loaded.board, wanted);
  const body = await changeBoard(
    tx,
    actor,
    {
      changes: [{ op: 'replace', placements }],
      reason: 'load_plan',
      leftOut: wanted.length - placements.length,
      planId: id,
    },
    loaded,
  );
  return { status: 200, body };
}

export async function approveSavedPlan(
  tx: Db,
  actor: Actor & { personId: string | null },
  id: string,
): Promise<Outcome<PlannerPlan>> {
  await lockBoard(tx, actor.tenantId);
  const row = await planById(tx, actor.tenantId, id);
  if (!row) return unknownPlan();
  if (!actor.personId)
    return refuse(409, 'conflict', 'An approval needs a personal login with a name');
  if (!row.approvedAt) {
    await approvePlan(tx, actor.tenantId, id, actor.personId);
    await audit.record(tx, {
      tenantId: actor.tenantId,
      loginId: actor.loginId,
      supportGrantId: actor.supportGrantId,
      action: 'roster.plan_approve',
      entity: 'plan_snapshot',
      entityId: id,
      before: { approved: false },
      after: { approved: true, name: row.name },
    });
  }
  return reread(tx, actor.tenantId, id);
}

async function lockProblem(
  tx: Db,
  tenantId: string,
  row: PlanRow,
  personId: string | null,
): Promise<Refusal | null> {
  if (!personId) return refuse(409, 'conflict', 'A lock needs a personal login with a name');
  if (!row.approvedAt) return refuse(409, 'conflict', 'Approve this plan before locking it');
  if (!row.validFrom || !row.validTo)
    return refuse(409, 'conflict', 'This plan has no period. Save it with a first and a last day.');
  const other = await lockedPlanOverlapping(tx, tenantId, {
    id: row.id,
    from: row.validFrom,
    to: row.validTo,
  });
  if (other)
    return refuse(409, 'conflict', `The locked plan "${other}" already covers one of these days`);
  return null;
}

/** Locks an approved plan for its period, or takes the lock off. One locked plan per day (the database agrees). */
export async function lockPlan(
  tx: Db,
  actor: Actor & { personId: string | null },
  id: string,
  lock: boolean,
): Promise<Outcome<PlannerPlan>> {
  await lockBoard(tx, actor.tenantId);
  const row = await planById(tx, actor.tenantId, id);
  if (!row) return unknownPlan();
  if (lock === (row.lockedAt !== null))
    return { status: 200, body: await wirePlan(tx, actor.tenantId, row) };
  if (lock) {
    const problem = await lockProblem(tx, actor.tenantId, row, actor.personId);
    if (problem) return problem;
  }
  await setPlanLock(tx, actor.tenantId, id, lock ? actor.personId : null);
  await audit.record(tx, {
    tenantId: actor.tenantId,
    loginId: actor.loginId,
    supportGrantId: actor.supportGrantId,
    action: lock ? 'roster.plan_lock' : 'roster.plan_unlock',
    entity: 'plan_snapshot',
    entityId: id,
    before: { locked: !lock },
    after: { locked: lock, name: row.name, validFrom: row.validFrom, validTo: row.validTo },
  });
  return reread(tx, actor.tenantId, id);
}
