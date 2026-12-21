import type { PoolClient } from 'pg';

type Db = Pick<PoolClient, 'query'>;

/** The plant's cell written with this number ("Cell 4", "CELL-04"), read from its machines; null when none or several fit. */
export async function cellNamed(tx: Db, n: number): Promise<string | null> {
  const cells = (
    await tx.query('SELECT DISTINCT cell FROM machine WHERE cell ~ $1 ORDER BY cell', [
      `^[^0-9]*0*${Math.trunc(n)}$`,
    ])
  ).rows as Array<{ cell: string }>;
  return cells.length === 1 ? (cells[0]?.cell ?? null) : null;
}
