import { refuseErased } from './erasure.js';
import type { Pool, PoolClient } from 'pg';

type Db = Pick<PoolClient, 'query'>;

export interface NewPerson {
  name: string;
  team: string;
  title: string | null;
  phone: string | null;
  defaultShift: string | null;
  login: { username: string; role: string } | null;
}

/** Locks a customer's row by slug, whatever its status, until the transaction ends. */
export async function lockTenantBySlug(
  tx: Db,
  slug: string,
): Promise<{ id: string; status: string } | undefined> {
  return (await tx.query('SELECT id, status FROM tenant WHERE slug = $1 FOR UPDATE', [slug]))
    .rows[0];
}

/**
 * How many customers this database holds besides the named ones (and, when `sparedPlan` is given, besides those whose
 * plan starts with it); the table stays locked to the transaction's end.
 */
export async function countOtherTenants(
  tx: Db,
  slugs: string | readonly string[],
  sparedPlan?: string,
): Promise<number> {
  await tx.query('LOCK TABLE tenant IN SHARE ROW EXCLUSIVE MODE');
  const named = typeof slugs === 'string' ? [slugs] : [...slugs];
  const row = (
    await tx.query(
      'SELECT count(*)::int AS n FROM tenant WHERE slug <> ALL($1::text[]) AND ($2::text IS NULL OR left(plan, length($2)) <> $2)',
      [named, sparedPlan ?? null],
    )
  ).rows[0] as { n: number };
  return row.n;
}

export async function deleteTenantBySlug(tx: Db, slug: string): Promise<void> {
  await tx.query('DELETE FROM tenant WHERE slug = $1', [slug]);
}

export async function insertTenant(
  tx: Db,
  t: { slug: string; name: string; language: string; timeZone: string; plan?: string },
): Promise<string> {
  const row = (
    await tx.query(
      "INSERT INTO tenant (slug, name, language, time_zone, plan) VALUES ($1, $2, $3, $4, COALESCE($5, 'pilot')) RETURNING id",
      [t.slug, t.name, t.language, t.timeZone, t.plan ?? null],
    )
  ).rows[0] as { id: string };
  return row.id;
}

/**
 * `login.mustChangePassword` is false only where the password goes to a group that shares it (a prospect's trial): one
 * person's change would lock the rest out.
 */
export async function insertPeople(
  tx: Db,
  tenantId: string,
  people: NewPerson[],
  login: string | { passwordHash: string; mustChangePassword: boolean },
): Promise<void> {
  const { passwordHash, mustChangePassword } =
    typeof login === 'string' ? { passwordHash: login, mustChangePassword: true } : login;
  for (const p of people) {
    await refuseErased(tx, tenantId, p);
    const row = (
      await tx.query(
        'INSERT INTO person (tenant_id, name, team, title, phone, default_shift, active) VALUES ($1, $2, $3, $4, $5, $6, true) RETURNING id',
        [tenantId, p.name, p.team, p.title, p.phone, p.defaultShift],
      )
    ).rows[0] as { id: string };
    if (p.login)
      await tx.query(
        'INSERT INTO login (tenant_id, person_id, username, password_hash, role, shared, must_change_password) VALUES ($1, $2, $3, $4, $5, false, $6)',
        [tenantId, row.id, p.login.username, passwordHash, p.login.role, mustChangePassword],
      );
  }
}

/** A phone several people use: a sign-in with no person of its own, which asks who is using it. */
export async function insertSharedLogin(
  tx: Db,
  tenantId: string,
  login: { username: string; role: string; passwordHash: string; mustChangePassword: boolean },
): Promise<void> {
  await tx.query(
    `INSERT INTO login (tenant_id, person_id, username, password_hash, role, shared, must_change_password)
     VALUES ($1, NULL, $2, $3, $4, true, $5)`,
    [tenantId, login.username, login.passwordHash, login.role, login.mustChangePassword],
  );
}

export async function peopleByIds(
  tx: Db,
  tenantId: string,
  ids: readonly string[],
): Promise<{ id: string; name: string }[]> {
  return (
    await tx.query('SELECT id, name FROM person WHERE tenant_id = $1 AND id = ANY($2::uuid[])', [
      tenantId,
      ids,
    ])
  ).rows;
}

export async function activePerson(
  tx: Db,
  tenantId: string,
  personId: string,
): Promise<{ id: string; name: string } | undefined> {
  return (
    await tx.query('SELECT id, name FROM person WHERE tenant_id = $1 AND id = $2 AND active', [
      tenantId,
      personId,
    ])
  ).rows[0];
}

export async function activePeople(
  tx: Db,
  tenantId: string,
): Promise<{ id: string; name: string; team: string }[]> {
  return (
    await tx.query(
      'SELECT id, name, team FROM person WHERE tenant_id = $1 AND active ORDER BY name',
      [tenantId],
    )
  ).rows;
}

/**
 * The maintenance people who do planned work: the active team without its seats at a desk. A head, a plant head, the
 * admin and the live board's login plan or watch the work, so their hours are nobody's to fill.
 */
export async function maintenanceCrew(
  tx: Db,
  tenantId: string,
): Promise<{ id: string; name: string }[]> {
  return (
    await tx.query(
      `SELECT p.id, p.name FROM person p
        WHERE p.tenant_id = $1 AND p.active AND NOT p.pending AND p.team = 'maintenance'
          AND (NOT EXISTS (SELECT 1 FROM login l WHERE l.tenant_id = p.tenant_id AND l.person_id = p.id)
               OR EXISTS (SELECT 1 FROM login l WHERE l.tenant_id = p.tenant_id AND l.person_id = p.id
                             AND l.role NOT IN ('head', 'plant_head', 'admin', 'board')))
        ORDER BY p.name, p.id`,
      [tenantId],
    )
  ).rows;
}

export async function ensurePendingPerson(tx: Db, tenantId: string, name: string): Promise<string> {
  await refuseErased(tx, tenantId, { name });
  const inserted = await tx.query(
    `INSERT INTO person (tenant_id, name, team, active, pending)
       VALUES ($1, $2, 'production', true, true) RETURNING id`,
    [tenantId, name],
  );
  return inserted.rows[0].id as string;
}

/** Customers that still hold data (not offboarded): the list a nightly job fans out over. */
export async function jobTenantIds(pool: Pool): Promise<string[]> {
  const result = await pool.query('SELECT tenant_id FROM job_tenant_ids()');
  return result.rows.map((row) => row.tenant_id as string);
}

/** Retention: sessions dead (expired or revoked, whichever came first) since before `cutoff`. Never a live one. */
export async function purgeDeadSessions(tx: Db, tenantId: string, cutoff: Date): Promise<number> {
  const result = await tx.query(
    'DELETE FROM session WHERE tenant_id = $1 AND LEAST(expires_at, revoked_at) < $2',
    [tenantId, cutoff],
  );
  return result.rowCount ?? 0;
}

/**
 * What the analytics engine needs of a person: the id, the team, whether they are on, and their usual shift (the
 * workbook's Settings team list prints it, Bhaven's review row 66). Never a name or a phone.
 */
export async function peopleForEngine(
  tx: Db,
): Promise<{ id: string; team: string; active: boolean; default_shift: string | null }[]> {
  return (
    await tx.query('SELECT id, team, active, default_shift FROM person ORDER BY created_at, id')
  ).rows;
}

/** A company whose plan starts with a prefix: the demo server's prospect trials (`trial:<last day>`). */
export interface PlanTenant {
  slug: string;
  name: string;
  plan: string;
  status: string;
}

export async function tenantsOnPlan(db: Db, prefix: string): Promise<PlanTenant[]> {
  return (
    await db.query(
      'SELECT slug, name, plan, status FROM tenant WHERE left(plan, length($1)) = $1 ORDER BY plan, slug',
      [prefix],
    )
  ).rows as PlanTenant[];
}

/** Moves a company's plan and status (an owner-login write: the app's logins cannot touch the tenant row). */
export async function setTenantPlan(
  db: Db,
  slug: string,
  change: { plan?: string; status: 'active' | 'suspended' },
): Promise<void> {
  await db.query(
    'UPDATE tenant SET plan = COALESCE($2, plan), status = $3, updated_at = now() WHERE slug = $1',
    [slug, change.plan ?? null, change.status],
  );
}

/** Deletes a company with everything in it, only when its plan starts with the prefix; true when one went. */
export async function deleteTenantOnPlan(db: Db, slug: string, prefix: string): Promise<boolean> {
  const result = await db.query(
    'DELETE FROM tenant WHERE slug = $1 AND left(plan, length($2)) = $2',
    [slug, prefix],
  );
  return (result.rowCount ?? 0) > 0;
}

/** The sign-in names of a plant's logins, by login id (the demo's rebuild matches people across it by these). */
export async function usernamesOf(
  tx: Db,
  tenantId: string,
  ids: readonly string[],
): Promise<Map<string, string>> {
  const rows: { id: string; username: string }[] = (
    await tx.query('SELECT id, username FROM login WHERE tenant_id = $1 AND id = ANY($2::uuid[])', [
      tenantId,
      ids,
    ])
  ).rows;
  return new Map(rows.map((r) => [r.id, r.username]));
}

/** A plant's logins by sign-in name: the login id and its person. */
export async function loginsByUsername(
  tx: Db,
  tenantId: string,
  usernames: readonly string[],
): Promise<Map<string, { loginId: string; personId: string | null }>> {
  const rows: { id: string; username: string; person_id: string | null }[] = (
    await tx.query(
      'SELECT id, username, person_id FROM login WHERE tenant_id = $1 AND username = ANY($2::text[])',
      [tenantId, usernames],
    )
  ).rows;
  return new Map(rows.map((r) => [r.username, { loginId: r.id, personId: r.person_id }]));
}
