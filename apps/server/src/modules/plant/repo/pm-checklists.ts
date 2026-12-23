import type { PoolClient } from 'pg';
import { effectiveChecklist } from '@uptimo/domain/pm-checklist';
import { insertPmPlan } from './records.js';

type Db = Pick<PoolClient, 'query'>;

/** The plant's default PM interval, twice a year, for a machine type's plan that names no other. */
export const CATEGORY_PLAN_INTERVAL_DAYS = 182;

/**
 * The checklist a PM job on this machine uses (ADR 0097): the plan's own list when it has points, else the list
 * of the active plan for the machine's category, else none. `plan` is the plan the job runs under (the machine's
 * effective plan, or the switched-off one a close still accepts). The job's detail and its close both read this,
 * so the screen and the refusal always judge the same list.
 */
export async function pmChecklistFor(
  tx: Db,
  tenantId: string,
  machineId: string | null,
  plan: { checklist: readonly unknown[]; type?: unknown } | null,
): Promise<unknown[]> {
  const own = plan?.checklist ?? [];
  // Another PM type has its own points or none: never the full PM's (ADR 0278).
  if (own.length > 0 || machineId === null || plan?.type) return effectiveChecklist(own, []);
  // The category plan the resolver itself would take (R3): the most recently updated active one.
  const row = (
    await tx.query(
      `SELECT p.checklist FROM pm_plan p
        WHERE p.tenant_id = $1 AND p.active AND p.machine_id IS NULL
          AND p.category = (SELECT category FROM machine WHERE tenant_id = $1 AND id = $2)
        ORDER BY p.updated_at DESC, p.id LIMIT 1`,
      [tenantId, machineId],
    )
  ).rows[0];
  return effectiveChecklist(own, (row?.checklist as unknown[] | null) ?? []);
}

export interface CategoryChecklist {
  /** The machine type, spelled as `machine.category` spells it. */
  category: string;
  items: readonly unknown[];
  /** Days between two PMs of a machine that has no plan of its own; the plant default when left out. */
  intervalDays?: number;
}

export interface CategoryChecklistCounts {
  created: number;
  updated: number;
  /** The plan already held exactly this list. */
  unchanged: number;
}

/**
 * Writes each machine type's checklist on its category-level plan (ADR 0082, 0097), in the caller's tenant
 * transaction. A type without such a plan gets one, titled `<category> PM checklist`; a type that has one keeps
 * its title, interval and switch and only takes the list, so a second run changes nothing. A machine's own plan
 * is never read or written. The file's list replaces the stored one: limits typed in Settings on a category plan
 * are put back to the file's on the next run.
 */
export async function upsertCategoryChecklists(
  tx: Db,
  tenantId: string,
  checklists: readonly CategoryChecklist[],
): Promise<CategoryChecklistCounts> {
  // Held until the caller's transaction ends, so a plan typed in Settings meanwhile cannot make a second one.
  await tx.query('LOCK TABLE pm_plan IN SHARE ROW EXCLUSIVE MODE');
  const counts: CategoryChecklistCounts = { created: 0, updated: 0, unchanged: 0 };
  for (const entry of checklists) {
    const list = JSON.stringify(entry.items);
    const existing = (
      await tx.query(
        `SELECT id, checklist = $3::jsonb AS same FROM pm_plan
          WHERE tenant_id = $1 AND machine_id IS NULL AND category = $2
          ORDER BY active DESC, updated_at DESC, id LIMIT 1`,
        [tenantId, entry.category, list],
      )
    ).rows[0] as { id: string; same: boolean } | undefined;
    if (!existing) {
      await insertPmPlan(tx, tenantId, {
        category: entry.category,
        title: `${entry.category} PM checklist`,
        intervalDays: entry.intervalDays ?? CATEGORY_PLAN_INTERVAL_DAYS,
        checklist: entry.items,
      });
      counts.created += 1;
    } else if (existing.same) {
      counts.unchanged += 1;
    } else {
      await tx.query(
        `UPDATE pm_plan SET checklist = $3::jsonb, updated_at = now() WHERE tenant_id = $1 AND id = $2`,
        [tenantId, existing.id, list],
      );
      counts.updated += 1;
    }
  }
  return counts;
}

export interface MachineChecklistCounts {
  /** Machines whose active plan took the list. */
  updated: number;
  /** Machines whose active plans already held exactly this list. */
  unchanged: number;
  /** Machines in the list that have no active plan of their own: they keep their type's list, or none. */
  noPlan: string[];
}

/**
 * Writes a checklist on each machine's own active plans (ADR 0275), in the caller's tenant transaction: the plant's
 * form is per machine type, and a machine's type on the form is the plant's word, not `machine.category`, so the
 * list goes where ADR 0097 reads it first. `lists` maps a machine id to its list. A second run changes nothing.
 */
export async function setMachineChecklists(
  tx: Db,
  tenantId: string,
  lists: ReadonlyMap<string, { code: string; items: readonly unknown[] }>,
): Promise<MachineChecklistCounts> {
  const counts: MachineChecklistCounts = { updated: 0, unchanged: 0, noPlan: [] };
  for (const [machineId, entry] of lists) {
    const changed = await tx.query(
      `UPDATE pm_plan SET checklist = $3::jsonb, updated_at = now()
        WHERE tenant_id = $1 AND machine_id = $2 AND active AND pm_type_id IS NULL
          AND checklist IS DISTINCT FROM $3::jsonb`,
      [tenantId, machineId, JSON.stringify(entry.items)],
    );
    if ((changed.rowCount ?? 0) > 0) {
      counts.updated += 1;
      continue;
    }
    const held = await tx.query(
      'SELECT 1 FROM pm_plan WHERE tenant_id = $1 AND machine_id = $2 AND active AND pm_type_id IS NULL LIMIT 1',
      [tenantId, machineId],
    );
    if (held.rowCount) counts.unchanged += 1;
    else counts.noPlan.push(entry.code);
  }
  return counts;
}

/** The codes of the machines with an active PM plan of their own, in code order. */
export async function plannedMachineCodes(tx: Db, tenantId: string): Promise<string[]> {
  const rows = await tx.query<{ code: string }>(
    `SELECT DISTINCT m.code FROM pm_plan p JOIN machine m ON m.tenant_id = p.tenant_id AND m.id = p.machine_id
      WHERE p.tenant_id = $1 AND p.active AND p.pm_type_id IS NULL ORDER BY m.code`,
    [tenantId],
  );
  return rows.rows.map((r) => r.code);
}
