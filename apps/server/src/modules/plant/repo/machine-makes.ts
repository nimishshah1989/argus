import type { PoolClient } from 'pg';

type Db = Pick<PoolClient, 'query'>;

/** A machine's maker and model as the plant typed them (or approved them from its plate, ADR 0380). */
export interface MachineMakeModel {
  id: string;
  code: string;
  make: string | null;
  model: string | null;
}

/** Every machine still in use with a model typed: the lookup finds a model's words through one of them. */
export async function machineMakeModels(tx: Db, tenantId: string): Promise<MachineMakeModel[]> {
  return (
    await tx.query(
      `SELECT id, code, make, model FROM machine
       WHERE tenant_id = $1 AND status <> 'scrapped' AND model IS NOT NULL AND btrim(model) <> ''
       ORDER BY code`,
      [tenantId],
    )
  ).rows as MachineMakeModel[];
}

export async function machineMakeModel(
  tx: Db,
  tenantId: string,
  id: string,
): Promise<MachineMakeModel | null> {
  const result = await tx.query(
    `SELECT id, code, make, model FROM machine WHERE tenant_id = $1 AND id = $2`,
    [tenantId, id],
  );
  return (result.rows[0] as MachineMakeModel) ?? null;
}
