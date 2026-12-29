import type { PoolClient } from 'pg';

type Db = Pick<PoolClient, 'query'>;

/** What Floor Mode (ADR 0340) needs of a person: the name, the cell and the shift they usually work. */
export interface FloorPerson {
  id: string;
  name: string;
  cell: string | null;
  defaultShift: string | null;
  active: boolean;
  /** maintenance, production or vendor. */
  team: string;
}

/** These people, or with no ids every active one. Erased people are left out. */
export async function floorPeople(
  tx: Db,
  tenantId: string,
  ids?: readonly string[],
): Promise<FloorPerson[]> {
  const rows = (
    await tx.query(
      `SELECT id, name, cell, default_shift, active, team FROM person
        WHERE tenant_id = $1 AND erasure_hash IS NULL AND NOT pending
          AND ($2::uuid[] IS NULL OR id = ANY($2::uuid[]))
          AND ($2::uuid[] IS NOT NULL OR active)
        ORDER BY name, id`,
      [tenantId, ids ?? null],
    )
  ).rows as {
    id: string;
    name: string;
    cell: string | null;
    default_shift: string | null;
    active: boolean;
    team: string;
  }[];
  return rows.map((r) => ({
    id: r.id,
    name: r.name,
    cell: r.cell,
    defaultShift: r.default_shift,
    active: r.active,
    team: r.team,
  }));
}

/**
 * Active people with a personal login of one of these roles: a built-in role name, or the id of a role the plant made
 * on the Access screen. Floor Mode alerts go to them.
 */
export async function peopleInRoles(
  tx: Db,
  tenantId: string,
  roles: readonly string[],
): Promise<string[]> {
  if (roles.length === 0) return [];
  const ids = roles.filter((r) => /^[0-9a-f-]{36}$/.test(r));
  const rows = (
    await tx.query(
      `SELECT DISTINCT p.id FROM login l JOIN person p ON p.tenant_id = l.tenant_id AND p.id = l.person_id
        WHERE l.tenant_id = $1 AND NOT l.shared AND l.disabled_at IS NULL AND p.active AND p.erasure_hash IS NULL
          AND ((l.access_role_id IS NULL AND l.role = ANY($2::text[])) OR l.access_role_id = ANY($3::uuid[]))
        ORDER BY p.id`,
      [tenantId, roles, ids],
    )
  ).rows;
  return rows.map((r) => r.id as string);
}
