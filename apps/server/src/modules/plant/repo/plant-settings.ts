import type { PoolClient } from 'pg';

type Db = Pick<PoolClient, 'query'>;
export type Row = Record<string, unknown>;

/** The tables the generic settings routes write for this module's own resources. Names here are ours, never a caller's. */
export type SettingsTable =
  'machine' | 'segment' | 'machine_group' | 'shift' | 'list_item' | 'glossary_term' | 'pm_plan';

/** One table holding several lists: a resource reads and writes only the rows with this column value (null: unset). */
export interface Scope {
  column: string;
  value: string | null;
}

export async function selectAll(
  tx: Db,
  table: SettingsTable,
  order: string,
  scope?: Scope,
): Promise<Row[]> {
  const where = scope ? `WHERE ${scope.column} IS NOT DISTINCT FROM $1` : '';
  return (
    await tx.query(`SELECT * FROM ${table} ${where} ORDER BY ${order}`, scope ? [scope.value] : [])
  ).rows;
}

/** The full PM plans of one machine type: the type's own, and any one machine of that type has of its own (S85). */
export async function selectPmPlansOfType(tx: Db, type: string): Promise<Row[]> {
  return (
    await tx.query(
      `SELECT p.* FROM pm_plan p
        WHERE p.pm_type_id IS NULL
          AND ((p.machine_id IS NULL AND lower(p.category) = lower($1))
            OR p.machine_id IN (SELECT m.id FROM machine m WHERE lower(m.category) = lower($1)))
        ORDER BY p.title`,
      [type],
    )
  ).rows;
}

/**
 * The full-PM plans one machine page needs: the machine's own, and the plans of no machine whose category is the
 * machine's (its fallback). The machine page used to read every plan with every checklist (833 KB at 195 machines).
 */
export async function selectPmPlansFor(
  tx: Db,
  machineId: string,
  category: string | null,
): Promise<Row[]> {
  return (
    await tx.query(
      `SELECT * FROM pm_plan
        WHERE pm_type_id IS NULL
          AND (machine_id = $1 OR (machine_id IS NULL AND lower(category) = lower($2)))
        ORDER BY title`,
      [machineId, category ?? ''],
    )
  ).rows;
}

/** One row of this plant (the tenant policy hides every other plant's), locked for the edit. */
export async function selectOne(
  tx: Db,
  table: SettingsTable,
  id: string,
  scope?: Scope,
): Promise<Row | undefined> {
  const where = scope ? `AND ${scope.column} IS NOT DISTINCT FROM $2` : '';
  const params = scope ? [id, scope.value] : [id];
  return (await tx.query(`SELECT * FROM ${table} WHERE id = $1 ${where} FOR UPDATE`, params))
    .rows[0];
}

export async function exists(tx: Db, table: SettingsTable, id: string): Promise<boolean> {
  return ((await tx.query(`SELECT 1 FROM ${table} WHERE id = $1`, [id])).rowCount ?? 0) > 0;
}

/** Whether any machine of the segment is still in service (a segment with one cannot be switched off). */
export async function segmentHasLiveMachines(tx: Db, segmentId: string): Promise<boolean> {
  return (
    ((
      await tx.query(
        "SELECT 1 FROM machine WHERE segment_id = $1 AND status <> 'scrapped' LIMIT 1",
        [segmentId],
      )
    ).rowCount ?? 0) > 0
  );
}

/** Whether the segment is switched on (an unknown id counts as on: unknown ids are refused elsewhere). */
export async function segmentIsOn(tx: Db, segmentId: string): Promise<boolean> {
  const row = (await tx.query('SELECT active FROM segment WHERE id = $1', [segmentId])).rows[0];
  return row ? row.active === true : true;
}

/** Whether any shift other than this one is still switched on (a plant always keeps one). */
export async function hasOtherActiveShift(tx: Db, shiftId: string): Promise<boolean> {
  return (
    ((await tx.query('SELECT 1 FROM shift WHERE active AND id <> $1 LIMIT 1', [shiftId]))
      .rowCount ?? 0) > 0
  );
}

export async function insertRow(
  tx: Db,
  table: SettingsTable,
  tenantId: string,
  values: Record<string, unknown>,
): Promise<Row> {
  const columns = ['tenant_id', ...Object.keys(values)];
  const marks = columns.map((_, i) => `$${i + 1}`).join(', ');
  const sql = `INSERT INTO ${table} (${columns.join(', ')}) VALUES (${marks}) RETURNING *`;
  return (await tx.query(sql, [tenantId, ...Object.values(values)])).rows[0];
}

export async function updateRow(
  tx: Db,
  table: SettingsTable,
  id: string,
  values: Record<string, unknown>,
): Promise<Row> {
  const sets = Object.keys(values).map((column, i) => `${column} = $${i + 2}`);
  const sql = `UPDATE ${table} SET ${[...sets, 'updated_at = now()'].join(', ')} WHERE id = $1 RETURNING *`;
  return (await tx.query(sql, [id, ...Object.values(values)])).rows[0];
}

/** Whether this plant has the shift, and whether it is switched on; undefined when it has no such shift. */
export async function shiftIsOn(tx: Db, id: string): Promise<boolean | undefined> {
  const row = (await tx.query('SELECT active FROM shift WHERE id = $1', [id])).rows[0];
  return row?.active as boolean | undefined;
}

/** The segment a group belongs to; undefined when this plant has no such group. */
export async function groupSegment(tx: Db, id: string): Promise<string | undefined> {
  const row = (await tx.query('SELECT segment_id FROM machine_group WHERE id = $1', [id])).rows[0];
  return row?.segment_id as string | undefined;
}

/**
 * Whether the plant has left this machine out of production data (ticket 77a). The switch is one key of the machine's
 * `metadata`; it is absent, not false, when the machine is counted.
 */
export const isLeftOut = (row: Row): boolean =>
  (row.metadata as Record<string, unknown> | null)?.excludedFromProduction === true;

/** Whether the plant hid this one machine from the live board (S85): kept in `metadata`, like the production switch. */
export const isOffBoard = (row: Row): boolean =>
  (row.metadata as Record<string, unknown> | null)?.hiddenFromBoard === true;

/** Hide the machine from the live board or show it again, leaving the rest of its metadata as it is. */
export async function setOffBoard(tx: Db, id: string, hidden: boolean): Promise<void> {
  await tx.query(
    `UPDATE machine
        SET metadata = CASE WHEN $2::boolean THEN metadata || '{"hiddenFromBoard": true}'::jsonb
                            ELSE metadata - 'hiddenFromBoard' END,
            updated_at = now()
      WHERE id = $1`,
    [id, hidden],
  );
}

/** Switch the machine out of production data or back in, leaving the rest of its metadata as it is. */
export async function setLeftOut(tx: Db, id: string, leftOut: boolean): Promise<void> {
  await tx.query(
    `UPDATE machine
        SET metadata = CASE WHEN $2::boolean THEN metadata || '{"excludedFromProduction": true}'::jsonb
                            ELSE metadata - 'excludedFromProduction' END,
            updated_at = now()
      WHERE id = $1`,
    [id, leftOut],
  );
}

export interface NewMove {
  tenantId: string;
  machineId: string;
  fromCell: string | null;
  toCell: string | null;
  effectiveFrom: string;
}

export async function insertMove(tx: Db, move: NewMove): Promise<void> {
  await tx.query(
    'INSERT INTO machine_move (tenant_id, machine_id, from_cell, to_cell, effective_from) VALUES ($1, $2, $3, $4, $5)',
    [move.tenantId, move.machineId, move.fromCell, move.toCell, move.effectiveFrom],
  );
}

export interface MoveCorrection {
  tenantId: string;
  machineId: string;
  moveId: string;
  effectiveFrom: string;
}

/** Correct one move's effective date; undefined when this plant's machine has no such move. */
export async function correctMove(tx: Db, move: MoveCorrection): Promise<Row | undefined> {
  return (
    await tx.query(
      `UPDATE machine_move SET effective_from = $1, updated_at = now()
        WHERE id = $2 AND machine_id = $3 AND tenant_id = $4
        RETURNING id, machine_id, from_cell, to_cell, effective_from::text AS effective_from`,
      [move.effectiveFrom, move.moveId, move.machineId, move.tenantId],
    )
  ).rows[0];
}

/** The date of the machine's newest cell move, or undefined when it has never moved. */
export async function latestMoveDate(tx: Db, machineId: string): Promise<string | undefined> {
  const row = (
    await tx.query(
      'SELECT effective_from::text AS day FROM machine_move WHERE machine_id = $1 ORDER BY effective_from DESC LIMIT 1',
      [machineId],
    )
  ).rows[0];
  return row?.day as string | undefined;
}

/** A machine's cell moves, newest first. */
export async function selectMoves(tx: Db, machineId: string): Promise<Row[]> {
  return (
    await tx.query(
      `SELECT id, machine_id, from_cell, to_cell, effective_from::text AS effective_from
         FROM machine_move WHERE machine_id = $1 ORDER BY effective_from DESC, created_at DESC, id`,
      [machineId],
    )
  ).rows;
}

/**
 * How a resource's rows are read and written. The plant's own resources use `tableStore`; another module's resource
 * (the duty roster, the ladder) brings a store built in its own repo, so its tables are only ever named there.
 * `remove`, when a store has it, is what `active: false` does (a roster line has no switch of its own).
 */
export interface Store {
  /** The rows to list; `filter` is what the resource's `listFilter` asked for. */
  all(tx: Db, filter?: Record<string, unknown>): Promise<Row[]>;
  /** One row of this plant, locked for the edit. */
  one(tx: Db, id: string): Promise<Row | undefined>;
  insert(tx: Db, tenantId: string, values: Record<string, unknown>): Promise<Row>;
  update(tx: Db, id: string, values: Record<string, unknown>): Promise<Row>;
  remove?(tx: Db, id: string): Promise<void>;
}

export const tableStore = (table: SettingsTable, order: string, scope?: Scope): Store => ({
  all: (tx) => selectAll(tx, table, order, scope),
  one: (tx, id) => selectOne(tx, table, id, scope),
  insert: (tx, tenantId, values) => insertRow(tx, table, tenantId, values),
  update: (tx, id, values) => updateRow(tx, table, id, values),
});
