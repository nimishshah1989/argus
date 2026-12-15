import type { PoolClient } from 'pg';
import type { PlannerPosition, SnapshotPlacement } from '@uptimo/shared';

type Db = Pick<PoolClient, 'query'>;

/** One writer at a time per plant: a change reads the whole board, checks it and writes the difference. */
export async function lockBoard(tx: Db, tenantId: string): Promise<void> {
  await tx.query(`SELECT pg_advisory_xact_lock(hashtextextended('roster|' || $1::text, 0))`, [
    tenantId,
  ]);
}

const POSITION = `id, cell, section, label, category, team, machine_id AS "machineId",
  machine_group AS "machineGroup", required, active, sort`;

export async function selectPositions(tx: Db, tenantId: string): Promise<PlannerPosition[]> {
  return (
    await tx.query(
      `SELECT ${POSITION} FROM position WHERE tenant_id = $1 ORDER BY cell, sort, created_at, id`,
      [tenantId],
    )
  ).rows;
}

export async function positionById(
  tx: Db,
  tenantId: string,
  id: string,
): Promise<PlannerPosition | undefined> {
  return (
    await tx.query(`SELECT ${POSITION} FROM position WHERE tenant_id = $1 AND id = $2 FOR UPDATE`, [
      tenantId,
      id,
    ])
  ).rows[0];
}

type PositionFields = Omit<PlannerPosition, 'id'>;

const POSITION_COLUMNS: Record<keyof PositionFields, string> = {
  cell: 'cell',
  section: 'section',
  label: 'label',
  category: 'category',
  team: 'team',
  machineId: 'machine_id',
  machineGroup: 'machine_group',
  required: 'required',
  active: 'active',
  sort: 'sort',
};

const stored = (key: string, value: unknown): unknown =>
  key === 'required' ? JSON.stringify(value) : value;

export async function insertPosition(
  tx: Db,
  tenantId: string,
  fields: PositionFields,
): Promise<PlannerPosition> {
  const keys = Object.keys(POSITION_COLUMNS) as (keyof PositionFields)[];
  const values = keys.map((k) => stored(k, fields[k]));
  return (
    await tx.query(
      `INSERT INTO position (tenant_id, kind, ${keys.map((k) => POSITION_COLUMNS[k]).join(', ')})
       VALUES ($1, $2, ${keys.map((_, i) => `$${i + 3}`).join(', ')}) RETURNING ${POSITION}`,
      [tenantId, fields.machineId ? 'machine' : 'support', ...values],
    )
  ).rows[0];
}

/** `kind` follows the machine link, as the CHECK of 0017 wants it. */
export async function updatePosition(
  tx: Db,
  tenantId: string,
  id: string,
  fields: Partial<PositionFields>,
): Promise<PlannerPosition> {
  const set = ['updated_at = now()'];
  const values: unknown[] = [tenantId, id];
  for (const key of Object.keys(POSITION_COLUMNS) as (keyof PositionFields)[]) {
    if (fields[key] === undefined) continue;
    values.push(stored(key, fields[key]));
    set.push(`${POSITION_COLUMNS[key]} = $${values.length}`);
  }
  if (fields.machineId !== undefined)
    set.push(`kind = '${fields.machineId === null ? 'support' : 'machine'}'`);
  return (
    await tx.query(
      `UPDATE position SET ${set.join(', ')} WHERE tenant_id = $1 AND id = $2 RETURNING ${POSITION}`,
      values,
    )
  ).rows[0];
}

export interface StoredPlacement extends SnapshotPlacement {
  id: string;
}

/** The board in lane order: within a position and shift, the placement written first is the first lane. */
export async function selectPlacements(tx: Db, tenantId: string): Promise<StoredPlacement[]> {
  return (
    await tx.query(
      `SELECT pl.id, pl.position_id AS "positionId", pl.shift_code AS "shiftCode", pl.person_id AS "personId",
              pl.hours
       FROM placement pl JOIN position p ON p.tenant_id = pl.tenant_id AND p.id = pl.position_id
       WHERE pl.tenant_id = $1
       ORDER BY p.cell, p.sort, p.created_at, p.id, pl.shift_code, pl.created_at, pl.id`,
      [tenantId],
    )
  ).rows;
}

export async function deletePlacements(tx: Db, tenantId: string, ids: string[]): Promise<void> {
  if (ids.length === 0) return;
  await tx.query('DELETE FROM placement WHERE tenant_id = $1 AND id = ANY($2::uuid[])', [
    tenantId,
    ids,
  ]);
}

export async function deletePlacementsOfPosition(
  tx: Db,
  tenantId: string,
  positionId: string,
): Promise<number> {
  const gone = await tx.query('DELETE FROM placement WHERE tenant_id = $1 AND position_id = $2', [
    tenantId,
    positionId,
  ]);
  return gone.rowCount ?? 0;
}

export async function setPlacementHours(
  tx: Db,
  tenantId: string,
  id: string,
  hours: number | null,
): Promise<void> {
  await tx.query(
    'UPDATE placement SET hours = $3, updated_at = now() WHERE tenant_id = $1 AND id = $2',
    [tenantId, id, hours],
  );
}

/** Rows written in one call keep their order: each gets a creation time one microsecond after the one before. */
export async function insertPlacements(
  tx: Db,
  tenantId: string,
  rows: readonly SnapshotPlacement[],
): Promise<void> {
  if (rows.length === 0) return;
  await tx.query(
    `INSERT INTO placement (tenant_id, position_id, shift_code, person_id, hours, created_at)
     SELECT $1, (r.v->>'positionId')::uuid, r.v->>'shiftCode', (r.v->>'personId')::uuid,
            (r.v->>'hours')::smallint, clock_timestamp() + (r.n * interval '1 microsecond')
     FROM jsonb_array_elements($2::jsonb) WITH ORDINALITY AS r(v, n)
     ORDER BY r.n`,
    [tenantId, JSON.stringify(rows)],
  );
}
