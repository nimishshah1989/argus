import type { PoolClient } from 'pg';
import type { PmOccurrenceSource } from '@uptimo/shared';

/**
 * One dated visit from the workbook (`pnpm pm:dates`), in the state the sheet gives it: done (with its day), missed
 * (past and not done) or proposed. A day the plan already holds is left as it is; false then.
 */
export async function importOccurrence(
  client: PoolClient,
  tenantId: string,
  input: {
    planId: string;
    machineId: string;
    plannedOn: string;
    source: PmOccurrenceSource;
    state: 'done' | 'missed' | 'proposed';
    doneOn: string | null;
  },
): Promise<boolean> {
  const rows = (
    await client.query(
      `INSERT INTO pm_occurrence (tenant_id, pm_plan_id, machine_id, planned_on, source, state, done_on)
       VALUES ($1, $2, $3, $4, $5, $6, $7)
       ON CONFLICT ON CONSTRAINT pm_occurrence_plan_machine_day_unique DO NOTHING
       RETURNING id`,
      [
        tenantId,
        input.planId,
        input.machineId,
        input.plannedOn,
        input.source,
        input.state,
        input.state === 'done' ? input.doneOn : null,
      ],
    )
  ).rows;
  return rows.length > 0;
}
