import type { PoolClient } from 'pg';
import { pmCheckPointSchema, type PmCheckPoint } from '@uptimo/shared';

type Db = Pick<PoolClient, 'query'>;

export interface CheckRow {
  machineId: string;
  typeId: string;
  doneOn: string;
  byPersonId: string;
  at: Date;
  points: PmCheckPoint[];
}

const pointsOf = (value: unknown): PmCheckPoint[] => {
  const parsed = pmCheckPointSchema.array().safeParse(value);
  return parsed.success ? parsed.data : [];
};

const checkRow = (row: Record<string, unknown>): CheckRow => ({
  machineId: row.machine_id as string,
  typeId: row.pm_type_id as string,
  doneOn: row.done_on as string,
  byPersonId: row.by_person_id as string,
  at: row.created_at as Date,
  points: pointsOf(row.points),
});

const COLUMNS =
  'machine_id, pm_type_id, done_on::text AS done_on, by_person_id, created_at, points';

/** The checks ticked from one day to another, both included. */
export async function checksBetween(
  tx: Db,
  tenantId: string,
  range: { from: string; to: string },
): Promise<CheckRow[]> {
  const rows = (
    await tx.query(
      `SELECT ${COLUMNS} FROM pm_check
        WHERE tenant_id = $1 AND done_on BETWEEN $2::date AND $3::date ORDER BY done_on, id`,
      [tenantId, range.from, range.to],
    )
  ).rows;
  return rows.map((row) => checkRow(row as Record<string, unknown>));
}

/** Each machine's last check of each type before a day: where the count of that day starts from. */
export async function lastChecksBefore(
  tx: Db,
  tenantId: string,
  day: string,
): Promise<Pick<CheckRow, 'machineId' | 'typeId' | 'doneOn'>[]> {
  const rows = (
    await tx.query(
      `SELECT machine_id, pm_type_id, max(done_on)::text AS done_on FROM pm_check
        WHERE tenant_id = $1 AND done_on < $2::date GROUP BY machine_id, pm_type_id`,
      [tenantId, day],
    )
  ).rows as { machine_id: string; pm_type_id: string; done_on: string }[];
  return rows.map((row) => ({
    machineId: row.machine_id,
    typeId: row.pm_type_id,
    doneOn: row.done_on,
  }));
}

/** Writes the day's check; false when that machine already has one of this type today. */
export async function insertCheck(
  tx: Db,
  tenantId: string,
  check: Omit<CheckRow, 'at'>,
): Promise<boolean> {
  const result = await tx.query(
    `INSERT INTO pm_check (tenant_id, machine_id, pm_type_id, done_on, by_person_id, points)
     VALUES ($1, $2, $3, $4, $5, $6::jsonb)
     ON CONFLICT (tenant_id, machine_id, pm_type_id, done_on) DO NOTHING`,
    [
      tenantId,
      check.machineId,
      check.typeId,
      check.doneOn,
      check.byPersonId,
      JSON.stringify(check.points),
    ],
  );
  return result.rowCount === 1;
}
