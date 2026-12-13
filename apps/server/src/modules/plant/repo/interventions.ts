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
