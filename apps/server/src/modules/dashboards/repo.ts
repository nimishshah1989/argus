import type { PoolClient } from 'pg';
import type { DashboardItem } from '@uptimo/shared';

type Db = Pick<PoolClient, 'query'>;

/** One `dashboard` row (migrations 0017 and 0055). */
export interface DashboardRow {
  id: string;
  name: string;
  ownerPersonId: string | null;
  ownerRole: string | null;
  items: DashboardItem[];
  isDefault: boolean;
  sharedWith: string[];
  sort: number;
  updatedAt: Date;
}

const COLUMNS = `id, name, owner_person_id AS "ownerPersonId", owner_role AS "ownerRole", items,
  is_default AS "isDefault", shared_with AS "sharedWith", sort, updated_at AS "updatedAt"`;

/** Every dashboard a reader may open: their own, their role's, and other people's shared with their role. */
export async function selectForReader(
  tx: Db,
  reader: { personId: string | null; role: string },
): Promise<DashboardRow[]> {
  const result = await tx.query(
    `SELECT ${COLUMNS} FROM dashboard
      WHERE owner_person_id = $1 OR owner_role = $2 OR $2 = ANY (shared_with)
      ORDER BY sort, created_at, id`,
    [reader.personId, reader.role],
  );
  return result.rows as DashboardRow[];
}

/** One dashboard by id, locked for the write that follows; null when the plant has none by that id. */
export async function selectForUpdate(tx: Db, id: string): Promise<DashboardRow | null> {
  const result = await tx.query(`SELECT ${COLUMNS} FROM dashboard WHERE id = $1 FOR UPDATE`, [id]);
  return (result.rows[0] as DashboardRow | undefined) ?? null;
}

/** The saved default of every role that has one. */
export async function selectRoleDefaults(tx: Db): Promise<DashboardRow[]> {
  const result = await tx.query(
    `SELECT ${COLUMNS} FROM dashboard WHERE owner_role IS NOT NULL AND is_default ORDER BY owner_role`,
  );
  return result.rows as DashboardRow[];
}

/**
 * One person's saves happen one at a time (held until the transaction ends), so two at the same moment cannot both
 * pass the limit or both mark a dashboard as the one that opens first.
 */
export async function lockPerson(tx: Db, personId: string): Promise<void> {
  await tx.query('SELECT pg_advisory_xact_lock(hashtext($1))', [`dashboards:${personId}`]);
}

export async function countOwn(tx: Db, personId: string): Promise<number> {
  const result = await tx.query(
    'SELECT count(*)::int AS n FROM dashboard WHERE owner_person_id = $1',
    [personId],
  );
  return result.rows[0].n as number;
}

/** No dashboard of the person opens first any more: the one about to be marked is the only one (a unique index). */
export async function clearPersonDefault(tx: Db, personId: string): Promise<void> {
  await tx.query(
    'UPDATE dashboard SET is_default = false, updated_at = now() WHERE owner_person_id = $1 AND is_default',
    [personId],
  );
}

export async function insertPersonal(
  tx: Db,
  input: {
    tenantId: string;
    personId: string;
    name: string;
    items: DashboardItem[];
    isDefault: boolean;
    sort: number;
  },
): Promise<DashboardRow> {
  const result = await tx.query(
    `INSERT INTO dashboard (tenant_id, name, owner_person_id, items, is_default, sort)
     VALUES ($1, $2, $3, $4, $5, $6) RETURNING ${COLUMNS}`,
    [
      input.tenantId,
      input.name,
      input.personId,
      JSON.stringify(input.items),
      input.isDefault,
      input.sort,
    ],
  );
  return result.rows[0] as DashboardRow;
}

export async function updateDashboard(
  tx: Db,
  id: string,
  next: { name: string; items: DashboardItem[]; isDefault: boolean; sharedWith: string[] },
): Promise<DashboardRow> {
  const result = await tx.query(
    `UPDATE dashboard SET name = $2, items = $3, is_default = $4, shared_with = $5, updated_at = now()
      WHERE id = $1 RETURNING ${COLUMNS}`,
    [id, next.name, JSON.stringify(next.items), next.isDefault, next.sharedWith],
  );
  return result.rows[0] as DashboardRow;
}

export async function deleteDashboard(tx: Db, id: string): Promise<void> {
  await tx.query('DELETE FROM dashboard WHERE id = $1', [id]);
}

/** The role's saved default, locked; null when the plant still uses the one in code. */
export async function selectRoleDefault(tx: Db, role: string): Promise<DashboardRow | null> {
  const result = await tx.query(
    `SELECT ${COLUMNS} FROM dashboard WHERE owner_role = $1 AND is_default FOR UPDATE`,
    [role],
  );
  return (result.rows[0] as DashboardRow | undefined) ?? null;
}

/** Save the role's default: one row per plant and role (the unique index of 0017), made or replaced. */
export async function upsertRoleDefault(
  tx: Db,
  input: { tenantId: string; role: string; name: string; items: DashboardItem[] },
): Promise<DashboardRow> {
  const result = await tx.query(
    `INSERT INTO dashboard (tenant_id, name, owner_role, items, is_default)
     VALUES ($1, $2, $3, $4, true)
     ON CONFLICT (tenant_id, owner_role) WHERE is_default AND owner_role IS NOT NULL
     DO UPDATE SET items = EXCLUDED.items, name = EXCLUDED.name, updated_at = now()
     RETURNING ${COLUMNS}`,
    [input.tenantId, input.name, input.role, JSON.stringify(input.items)],
  );
  return result.rows[0] as DashboardRow;
}
