import type { PoolClient } from 'pg';
import {
  PM_PLAN_COLUMNS,
  PM_PLAN_FROM,
  pmPlanRow,
  type PmPlan,
  type PmScheduledPlan,
} from './records.js';

type Db = Pick<PoolClient, 'query'>;

/** What the PM setup of one machine kind reads and writes of the plant (ADR 0278, second addendum). */

/** The kinds of machine the plant has, the biggest first, and any kind a PM type names that no machine has. */
export async function pmMachineKinds(
  tx: Db,
  tenantId: string,
): Promise<{ name: string; machines: number }[]> {
  return (
    await tx.query(
      `SELECT name, sum(one)::int AS machines FROM (
         SELECT category AS name, 1 AS one FROM machine
          WHERE tenant_id = $1 AND status <> 'scrapped' AND category IS NOT NULL
         UNION ALL SELECT unnest(categories), 0 FROM pm_type WHERE tenant_id = $1
       ) kinds GROUP BY name ORDER BY sum(one) DESC, name`,
      [tenantId],
    )
  ).rows as { name: string; machines: number }[];
}

export async function machinesOfKind(
  tx: Db,
  tenantId: string,
  category: string,
): Promise<{ id: string; code: string; cell: string | null }[]> {
  return (
    await tx.query(
      `SELECT id, code, cell FROM machine
        WHERE tenant_id = $1 AND status <> 'scrapped' AND category = $2 ORDER BY code, id`,
      [tenantId, category],
    )
  ).rows as { id: string; code: string; cell: string | null }[];
}

/** The kind's own full PM: the plan a machine without one of its own runs (R3). */
export async function categoryPmPlan(
  tx: Db,
  tenantId: string,
  category: string,
): Promise<PmPlan | null> {
  const row = (
    await tx.query(
      `SELECT ${PM_PLAN_COLUMNS} FROM ${PM_PLAN_FROM}
        WHERE p.tenant_id = $1 AND p.active AND p.pm_type_id IS NULL AND p.machine_id IS NULL AND p.category = $2
        ORDER BY p.updated_at DESC, p.id LIMIT 1`,
      [tenantId, category],
    )
  ).rows[0];
  return row ? pmPlanRow(row as Record<string, unknown>) : null;
}

/**
 * Notes the first day of a machine's full PM, so the nightly run keeps its next one coming, and returns the plan it runs
 * on. A machine on its kind's plan gets its own row first, with that plan's frequency and time and no points of its own,
 * so it goes on following the kind's checklist.
 */
export async function startFullPm(
  tx: Db,
  tenantId: string,
  plan: PmScheduledPlan,
  startsOn: string,
): Promise<string> {
  const row = (
    plan.ownPlan
      ? await tx.query(
          `UPDATE pm_plan SET starts_on = $3, updated_at = now()
            WHERE tenant_id = $1 AND id = $2 RETURNING id`,
          [tenantId, plan.id, startsOn],
        )
      : await tx.query(
          `INSERT INTO pm_plan (tenant_id, machine_id, title, interval_days, standard_minutes, starts_on)
           VALUES ($1, $2, $3, $4, $5, $6) RETURNING id`,
          [tenantId, plan.machineId, plan.title, plan.intervalDays, plan.standardMinutes, startsOn],
        )
  ).rows[0];
  return row.id as string;
}
