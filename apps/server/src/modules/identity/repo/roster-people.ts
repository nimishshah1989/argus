import type { PoolClient } from 'pg';
import type { PlannerPerson, PlannerPersonUpdate } from '@uptimo/shared';

type Db = Pick<PoolClient, 'query'>;

const SELECT = `id, name, title, employee_code, employment_type, cell, machine_group, max_shift_hours, two_machines,
  two_machines_long, works_sunday, fixed_shift, roster_role, active, team`;

const PLANNED = `team IN ('production', 'maintenance') AND erasure_hash IS NULL`;

function twoMachinesOf(row: Record<string, unknown>): PlannerPerson['twoMachines'] {
  if (row.two_machines === null) return null;
  if (!row.two_machines) return 'no';
  return row.two_machines_long ? 'long' : 'short';
}

function toPerson(row: Record<string, unknown>): PlannerPerson {
  return {
    id: row.id as string,
    name: row.name as string,
    title: row.title as string | null,
    employeeCode: row.employee_code as string | null,
    employmentType: row.employment_type as PlannerPerson['employmentType'],
    cell: row.cell as string | null,
    machineGroup: row.machine_group as string | null,
    maxShiftHours: row.max_shift_hours as number | null,
    twoMachines: twoMachinesOf(row),
    worksSunday: row.works_sunday as boolean | null,
    fixedShift: row.fixed_shift as string | null,
    rosterRole: row.roster_role as string | null,
    active: row.active as boolean,
    team: row.team as PlannerPerson['team'],
  };
}

/**
 * The people the manpower planner plans: production and maintenance staff with their planner details (ADR 0100).
 * Vendors, erased people and people still waiting to be confirmed are left out. People who left are included, so the
 * planner can say "left but still placed".
 */
export async function rosterPeople(tx: Db, tenantId: string): Promise<PlannerPerson[]> {
  const rows = await tx.query(
    `SELECT ${SELECT} FROM person WHERE tenant_id = $1 AND ${PLANNED} AND NOT pending ORDER BY name, id`,
    [tenantId],
  );
  return rows.rows.map(toPerson);
}

const COLUMNS: Record<Exclude<keyof PlannerPersonUpdate, 'twoMachines'>, string> = {
  employeeCode: 'employee_code',
  employmentType: 'employment_type',
  cell: 'cell',
  machineGroup: 'machine_group',
  maxShiftHours: 'max_shift_hours',
  worksSunday: 'works_sunday',
  fixedShift: 'fixed_shift',
  rosterRole: 'roster_role',
};

/** The columns and values an update sets; "two machines" is one answer kept in two columns (migration 0035). */
function assignments(fields: PlannerPersonUpdate): [string, unknown][] {
  const out: [string, unknown][] = [];
  for (const [key, column] of Object.entries(COLUMNS)) {
    const value = fields[key as keyof typeof COLUMNS];
    if (value !== undefined) out.push([column, value]);
  }
  const two = fields.twoMachines;
  if (two !== undefined) {
    out.push(['two_machines', two === null ? null : two !== 'no']);
    out.push(['two_machines_long', two === null ? null : two === 'long']);
  }
  return out;
}

/** Sets the planner's details of one planned person; undefined keys stay. Returns undefined when nobody matches. */
export async function updateRosterPerson(
  tx: Db,
  tenantId: string,
  personId: string,
  fields: PlannerPersonUpdate,
): Promise<{ before: PlannerPerson; after: PlannerPerson } | undefined> {
  const where = `tenant_id = $1 AND id = $2 AND ${PLANNED}`;
  const found = await tx.query(`SELECT ${SELECT} FROM person WHERE ${where} FOR UPDATE`, [
    tenantId,
    personId,
  ]);
  if (!found.rows[0]) return undefined;
  const values: unknown[] = [tenantId, personId];
  const set = ['updated_at = now()'];
  for (const [column, value] of assignments(fields)) {
    values.push(value);
    set.push(`${column} = $${values.length}`);
  }
  const updated = await tx.query(
    `UPDATE person SET ${set.join(', ')} WHERE ${where} RETURNING ${SELECT}`,
    values,
  );
  return { before: toPerson(found.rows[0]), after: toPerson(updated.rows[0]) };
}

/** Whether another person of this plant already carries this employee code (it is unique per plant). */
export async function employeeCodeTaken(
  tx: Db,
  tenantId: string,
  code: string,
  exceptId: string,
): Promise<boolean> {
  const rows = await tx.query(
    'SELECT 1 FROM person WHERE tenant_id = $1 AND employee_code = $2 AND id <> $3 LIMIT 1',
    [tenantId, code, exceptId],
  );
  return rows.rows.length > 0;
}

/** The names of these people, by id, for a line such as "approved by". An erased person has none. */
export async function rosterNames(
  tx: Db,
  tenantId: string,
  ids: readonly string[],
): Promise<ReadonlyMap<string, string>> {
  if (ids.length === 0) return new Map();
  const rows: { id: string; name: string }[] = (
    await tx.query(
      'SELECT id, name FROM person WHERE tenant_id = $1 AND id = ANY($2::uuid[]) AND erasure_hash IS NULL',
      [tenantId, ids],
    )
  ).rows;
  return new Map(rows.map((row) => [row.id, row.name]));
}
