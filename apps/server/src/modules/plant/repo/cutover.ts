import type { PoolClient } from 'pg';
import { insertMachines, type NewMachine } from './seed.js';

type Db = Pick<PoolClient, 'query'>;

/** What the plant holds of the registers a workbook also carries: enough to add only what is missing. */
export interface RegisterState {
  machines: Array<{ code: string; cell: string | null; location: string | null }>;
  /** One line per held cell move: machine code, day, from cell, to cell. */
  moves: Array<{ code: string; day: string; fromCell: string | null; toCell: string | null }>;
}

export interface RegisterMove {
  code: string;
  day: string;
  fromCell: string | null;
  toCell: string | null;
  fromLocation: string | null;
  toLocation: string | null;
}

export async function registerState(tx: Db, tenantId: string): Promise<RegisterState> {
  const machines = (
    await tx.query('SELECT code, cell, location FROM machine WHERE tenant_id = $1 ORDER BY code', [
      tenantId,
    ])
  ).rows as RegisterState['machines'];
  const moves = (
    await tx.query(
      `SELECT m.code, v.effective_from::text AS day, v.from_cell AS "fromCell", v.to_cell AS "toCell"
         FROM machine_move v JOIN machine m ON m.id = v.machine_id AND m.tenant_id = v.tenant_id
        WHERE v.tenant_id = $1`,
      [tenantId],
    )
  ).rows as RegisterState['moves'];
  return { machines, moves };
}

/**
 * The cutover load's register writes, in the caller's tenant transaction: machines the plant lacks and cell moves it
 * has no line for. Inserts only: no row the plant holds is changed or deleted.
 */
export async function addRegisterRows(
  tx: Db,
  tenantId: string,
  input: {
    machines: readonly NewMachine[];
    moves: readonly RegisterMove[];
  },
): Promise<void> {
  const segments = (await tx.query('SELECT id, code FROM segment WHERE tenant_id = $1', [tenantId]))
    .rows as Array<{ id: string; code: string }>;
  const segmentIds = new Map(segments.map((segment) => [segment.code, segment.id]));
  const unknown = input.machines.find((machine) => !segmentIds.has(machine.segment));
  if (unknown) throw new Error(`cutover: machine ${unknown.code} names no segment of this plant`);
  await insertMachines(tx, tenantId, segmentIds, [...input.machines]);
  for (const move of input.moves) {
    await tx.query(
      `INSERT INTO machine_move (tenant_id, machine_id, from_cell, to_cell, from_location, to_location, effective_from)
       SELECT $1, id, $3, $4, $5, $6, $7 FROM machine WHERE tenant_id = $1 AND code = $2`,
      [
        tenantId,
        move.code,
        move.fromCell,
        move.toCell,
        move.fromLocation,
        move.toLocation,
        move.day,
      ],
    );
  }
}
