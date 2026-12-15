import type { PoolClient } from 'pg';
import type { PlanSummary, SnapshotPlacement } from '@uptimo/shared';

type Db = Pick<PoolClient, 'query'>;

/** Saved plans (`plan_snapshot`). People are ids here; the names are the identity module's to give. */

const PLAN = `s.id, s.name, s.created_at AS "createdAt", s.taken_by_person_id AS "takenById", s.summary,
  s.approved_by_person_id AS "approvedById", s.approved_at AS "approvedAt",
  to_char(s.valid_from, 'YYYY-MM-DD') AS "validFrom", to_char(s.valid_to, 'YYYY-MM-DD') AS "validTo",
  s.locked_by_person_id AS "lockedById", s.locked_at AS "lockedAt"`;
const PLAN_FROM = 'plan_snapshot s';
export interface PlanRow {
  id: string;
  name: string;
  createdAt: Date;
  takenById: string | null;
  summary: unknown;
  approvedById: string | null;
  approvedAt: Date | null;
  validFrom: string | null;
  validTo: string | null;
  lockedById: string | null;
  lockedAt: Date | null;
}

export async function selectPlans(tx: Db, tenantId: string): Promise<PlanRow[]> {
  return (
    await tx.query(
      `SELECT ${PLAN} FROM ${PLAN_FROM} WHERE s.tenant_id = $1 ORDER BY s.created_at DESC, s.id`,
      [tenantId],
    )
  ).rows;
}

export async function planById(
  tx: Db,
  tenantId: string,
  id: string,
): Promise<(PlanRow & { placements: unknown }) | undefined> {
  return (
    await tx.query(
      `SELECT ${PLAN}, s.placements FROM ${PLAN_FROM} WHERE s.tenant_id = $1 AND s.id = $2`,
      [tenantId, id],
    )
  ).rows[0];
}

export interface NewPlan {
  name: string;
  placements: readonly SnapshotPlacement[];
  summary: PlanSummary;
  takenBy: string | null;
  approvedBy: string | null;
  validFrom: string | null;
  validTo: string | null;
}

export async function insertPlan(tx: Db, tenantId: string, plan: NewPlan): Promise<string> {
  return (
    await tx.query(
      `INSERT INTO plan_snapshot (tenant_id, name, placements, summary, taken_by_person_id,
                                  approved_by_person_id, approved_at, valid_from, valid_to)
       VALUES ($1, $2, $3, $4, $5, $6, CASE WHEN $6::uuid IS NULL THEN NULL ELSE now() END, $7, $8)
       RETURNING id`,
      [
        tenantId,
        plan.name,
        JSON.stringify(plan.placements),
        JSON.stringify(plan.summary),
        plan.takenBy,
        plan.approvedBy,
        plan.validFrom,
        plan.validTo,
      ],
    )
  ).rows[0].id;
}

export async function deletePlan(tx: Db, tenantId: string, id: string): Promise<void> {
  await tx.query('DELETE FROM plan_snapshot WHERE tenant_id = $1 AND id = $2', [tenantId, id]);
}

export async function approvePlan(
  tx: Db,
  tenantId: string,
  id: string,
  personId: string,
): Promise<void> {
  await tx.query(
    `UPDATE plan_snapshot SET approved_by_person_id = $3, approved_at = now(), updated_at = now()
     WHERE tenant_id = $1 AND id = $2 AND approved_at IS NULL`,
    [tenantId, id, personId],
  );
}

/** Lock with a person, or unlock with null. The database refuses a lock that shares a day with another one. */
export async function setPlanLock(
  tx: Db,
  tenantId: string,
  id: string,
  personId: string | null,
): Promise<void> {
  await tx.query(
    `UPDATE plan_snapshot SET locked_by_person_id = $3,
            locked_at = CASE WHEN $3::uuid IS NULL THEN NULL ELSE now() END, updated_at = now()
     WHERE tenant_id = $1 AND id = $2`,
    [tenantId, id, personId],
  );
}

/** The locked plan that covers the day, with its placements. */
export async function lockedPlanOn(
  tx: Db,
  tenantId: string,
  day: string,
): Promise<(PlanRow & { placements: unknown }) | undefined> {
  return (
    await tx.query(
      `SELECT ${PLAN}, s.placements FROM ${PLAN_FROM}
       WHERE s.tenant_id = $1 AND s.locked_at IS NOT NULL AND s.valid_from <= $2::date AND s.valid_to >= $2::date`,
      [tenantId, day],
    )
  ).rows[0];
}

/** The newest approved plan whose placements carry this mark: the approval the board still stands on. */
export async function approvalWithMark(
  tx: Db,
  tenantId: string,
  mark: string,
): Promise<PlanRow | undefined> {
  return (
    await tx.query(
      `SELECT ${PLAN} FROM ${PLAN_FROM}
       WHERE s.tenant_id = $1 AND s.approved_at IS NOT NULL AND s.summary->>'fingerprint' = $2
       ORDER BY s.approved_at DESC LIMIT 1`,
      [tenantId, mark],
    )
  ).rows[0];
}

/** Another locked plan that shares a day with this period, if any. */
export async function lockedPlanOverlapping(
  tx: Db,
  tenantId: string,
  plan: { id: string; from: string; to: string },
): Promise<string | undefined> {
  return (
    await tx.query(
      `SELECT name FROM plan_snapshot
       WHERE tenant_id = $1 AND id <> $2 AND locked_at IS NOT NULL AND valid_from <= $4::date AND valid_to >= $3::date
       LIMIT 1`,
      [tenantId, plan.id, plan.from, plan.to],
    )
  ).rows[0]?.name;
}

/** The locked plans that cover any day of a period, with their placements. */
export async function lockedPlansBetween(
  tx: Db,
  tenantId: string,
  from: string,
  to: string,
): Promise<{ id: string; validFrom: string; validTo: string; placements: unknown }[]> {
  return (
    await tx.query(
      `SELECT id, to_char(valid_from, 'YYYY-MM-DD') AS "validFrom", to_char(valid_to, 'YYYY-MM-DD') AS "validTo",
              placements
       FROM plan_snapshot
       WHERE tenant_id = $1 AND locked_at IS NOT NULL AND valid_from <= $3::date AND valid_to >= $2::date`,
      [tenantId, from, to],
    )
  ).rows;
}
