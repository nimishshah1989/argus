import type { PoolClient } from 'pg';

type Db = Pick<PoolClient, 'query'>;
type Row = Record<string, unknown>;

/**
 * The intervention record (0015, DATA-MAP section 2): a change made on a machine or a PM plan, so insight 10 can say
 * whether it worked. `after.what` holds the maintenance head's words; `control` the comparison machines they chose.
 * No name is stored: who decided is a person id.
 */
export interface InterventionInput {
  tenantId: string;
  machineId: string | null;
  pmPlanId: string | null;
  changedOn: string;
  what: string;
  control: readonly string[];
  decidedByPersonId: string | null;
}

export async function interventionsForInsights(tx: Db): Promise<Row[]> {
  return (
    await tx.query(
      `SELECT id, machine_id, pm_plan_id, changed_on::text AS changed_on, control, after
         FROM intervention ORDER BY changed_on, id`,
    )
  ).rows;
}

export async function insertIntervention(tx: Db, input: InterventionInput): Promise<Row> {
  const row = (
    await tx.query(
      `INSERT INTO intervention
         (tenant_id, machine_id, pm_plan_id, changed_on, control, after, decided_by_person_id, decided_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, now())
       RETURNING id, machine_id, pm_plan_id, changed_on::text AS changed_on, control, after`,
      [
        input.tenantId,
        input.machineId,
        input.pmPlanId,
        input.changedOn,
        JSON.stringify(input.control),
        JSON.stringify({ what: input.what }),
        input.decidedByPersonId,
      ],
    )
  ).rows[0];
  return row as Row;
}

/**
 * The field that names something this plant does not hold, or null when every id resolves: the machine, the PM plan
 * (a machine plan only: a category plan has no one machine to judge) and each comparison machine. Read under the
 * tenant's row-level security, so another plant's id is as unknown as a made-up one.
 */
export async function interventionTargetProblem(
  tx: Db,
  target: { machineId: string | null; pmPlanId: string | null; control: readonly string[] },
): Promise<'machineId' | 'pmPlanId' | 'control' | null> {
  const ids = [...new Set([target.machineId, ...target.control].filter((id) => id !== null))];
  const known = new Set(
    (await tx.query(`SELECT id FROM machine WHERE id = ANY($1::uuid[])`, [ids])).rows.map(
      (row) => row.id as string,
    ),
  );
  if (target.machineId !== null && !known.has(target.machineId)) return 'machineId';
  if (target.control.some((id) => !known.has(id))) return 'control';
  if (target.pmPlanId === null) return null;
  const plan = await tx.query(`SELECT machine_id FROM pm_plan WHERE id = $1`, [target.pmPlanId]);
  return plan.rows[0]?.machine_id ? null : 'pmPlanId';
}
