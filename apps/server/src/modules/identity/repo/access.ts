import type { PoolClient } from 'pg';

type Db = Pick<PoolClient, 'query'>;

/** A row of `access_role`: a plant-made role, or the plant's own version of a built-in one (`system`). */
export interface AccessRoleRow {
  id: string;
  key: string;
  name: string;
  base: string;
  system: boolean;
  capabilities: string[];
}

/**
 * The plant's row for a login's role (ADR 0130): the plant-made role it points at, or the plant's own version of
 * its built-in role. No row means the built-in capabilities apply.
 */
export const ROLE_JOIN = `LEFT JOIN access_role ar ON ar.tenant_id = l.tenant_id
  AND (ar.id = l.access_role_id OR (l.access_role_id IS NULL AND ar.system AND ar.key = l.role))`;

const COLUMNS = 'id, key, name, base, system, capabilities';

/** One writer at a time per plant: the admin-floor check and the in-use check read, then write. */
export async function lockAccessWrites(tx: Db, tenantId: string): Promise<void> {
  await tx.query('SELECT pg_advisory_xact_lock(hashtext($1))', [`access:${tenantId}`]);
}

export async function listAccessRoles(tx: Db, tenantId: string): Promise<AccessRoleRow[]> {
  return (
    await tx.query(
      `SELECT ${COLUMNS} FROM access_role WHERE tenant_id = $1 ORDER BY system DESC, lower(name), id`,
      [tenantId],
    )
  ).rows;
}

export async function accessRoleByKey(
  tx: Db,
  tenantId: string,
  key: string,
): Promise<AccessRoleRow | undefined> {
  return (
    await tx.query(`SELECT ${COLUMNS} FROM access_role WHERE tenant_id = $1 AND key = $2`, [
      tenantId,
      key,
    ])
  ).rows[0];
}

/** A plant-made role by its row id: what a login is pointed at. */
export async function customRoleById(
  tx: Db,
  tenantId: string,
  id: string,
): Promise<AccessRoleRow | undefined> {
  return (
    await tx.query(
      `SELECT ${COLUMNS} FROM access_role WHERE tenant_id = $1 AND id = $2 AND NOT system`,
      [tenantId, id],
    )
  ).rows[0];
}

export async function nameTaken(
  tx: Db,
  tenantId: string,
  name: string,
  exceptKey: string | null,
): Promise<boolean> {
  const result = await tx.query(
    `SELECT 1 FROM access_role
     WHERE tenant_id = $1 AND lower(btrim(name)) = lower(btrim($2)) AND ($3::text IS NULL OR key <> $3)`,
    [tenantId, name, exceptKey],
  );
  return result.rows.length > 0;
}

export async function keyTaken(tx: Db, tenantId: string, key: string): Promise<boolean> {
  return (await accessRoleByKey(tx, tenantId, key)) !== undefined;
}

export async function insertAccessRole(
  tx: Db,
  tenantId: string,
  role: Omit<AccessRoleRow, 'id'>,
): Promise<AccessRoleRow> {
  return (
    await tx.query(
      `INSERT INTO access_role (tenant_id, key, name, base, system, capabilities)
       VALUES ($1, $2, $3, $4, $5, $6::text[]) RETURNING ${COLUMNS}`,
      [tenantId, role.key, role.name, role.base, role.system, role.capabilities],
    )
  ).rows[0];
}

export async function updateAccessRole(
  tx: Db,
  tenantId: string,
  key: string,
  patch: { name: string; capabilities: readonly string[] },
): Promise<AccessRoleRow> {
  return (
    await tx.query(
      `UPDATE access_role SET name = $3, capabilities = $4::text[], updated_at = now()
       WHERE tenant_id = $1 AND key = $2 RETURNING ${COLUMNS}`,
      [tenantId, key, patch.name, patch.capabilities],
    )
  ).rows[0];
}

export async function deleteAccessRole(tx: Db, tenantId: string, key: string): Promise<void> {
  await tx.query('DELETE FROM access_role WHERE tenant_id = $1 AND key = $2', [tenantId, key]);
}

/** Logins that are on, counted per role: a plant-made role by its row id, a built-in one by its name. */
export async function loginCounts(tx: Db, tenantId: string): Promise<Map<string, number>> {
  const rows = (
    await tx.query(
      `SELECT COALESCE(access_role_id::text, role) AS holder, count(*)::int AS n
       FROM login WHERE tenant_id = $1 AND disabled_at IS NULL GROUP BY 1`,
      [tenantId],
    )
  ).rows;
  return new Map(rows.map((row) => [row.holder as string, row.n as number]));
}

/** Every login pointing at a plant-made role, on or off: the role cannot go while one does. */
export async function loginsHolding(tx: Db, tenantId: string, roleId: string): Promise<number> {
  const row = (
    await tx.query(
      'SELECT count(*)::int AS n FROM login WHERE tenant_id = $1 AND access_role_id = $2',
      [tenantId, roleId],
    )
  ).rows[0];
  return row.n as number;
}

/**
 * What a login's role holds at its plant right now, read inside the caller's transaction: the plant's own list, or
 * null when the built-in one applies. For a check that must hold after a lock, not only when the request arrived.
 */
export async function loginCapabilities(
  tx: Db,
  loginId: string,
): Promise<{ role: string; capabilities: string[] | null } | undefined> {
  return (
    await tx.query(`SELECT l.role, ar.capabilities FROM login l ${ROLE_JOIN} WHERE l.id = $1`, [
      loginId,
    ])
  ).rows[0];
}

/** A login's role, its plant-made role and the capabilities its role row holds (null = the built-in list). */
export async function loginAccessOf(
  tx: Db,
  id: string,
): Promise<
  | { username: string; role: string; capabilities: string[] | null; disabled_at: Date | null }
  | undefined
> {
  return (
    await tx.query(
      `SELECT l.username, l.role, ar.capabilities, l.disabled_at FROM login l ${ROLE_JOIN} WHERE l.id = $1`,
      [id],
    )
  ).rows[0];
}
