import type { PoolClient } from 'pg';
import { personColumns } from './placeholders.js';

type Db = Pick<PoolClient, 'query'>;

/** The plant's people for the on-roll load (ADR 0250): each with their own live, not shared, login if any. */
export interface RollPerson {
  id: string;
  name: string;
  team: string;
  pending: boolean;
  active: boolean;
  login: { id: string; username: string; role: string } | null;
}

export async function rollPeople(tx: Db): Promise<RollPerson[]> {
  const rows = (
    await tx.query(
      `SELECT p.id, p.name, p.team, p.pending, p.active, l.id AS login_id, l.username, l.role
         FROM person p
         LEFT JOIN LATERAL (SELECT id, username, role FROM login
                             WHERE person_id = p.id AND NOT shared AND disabled_at IS NULL
                             ORDER BY created_at LIMIT 1) l ON true
        WHERE p.erasure_hash IS NULL
        ORDER BY p.name, p.id`,
    )
  ).rows as Array<
    Omit<RollPerson, 'login'> & { login_id: string | null; username: string; role: string }
  >;
  return rows.map(({ login_id, username, role, ...p }) => ({
    ...p,
    login: login_id ? { id: login_id, username, role } : null,
  }));
}

export interface RollFields {
  name: string;
  team: string;
  title: string;
  employeeCode: string;
}

/** The kept person takes the roll's name, team, title and id, and is confirmed and on. */
export async function keepRollPerson(tx: Db, id: string, f: RollFields): Promise<void> {
  await tx.query(
    `UPDATE person SET name = $2, team = $3, title = $4, employee_code = $5, pending = false, active = true,
            updated_at = now() WHERE id = $1`,
    [id, f.name, f.team, f.title, f.employeeCode],
  );
}

export async function insertRollPerson(tx: Db, tenantId: string, f: RollFields): Promise<string> {
  return (
    await tx.query(
      'INSERT INTO person (tenant_id, name, team, title, employee_code) VALUES ($1, $2, $3, $4, $5) RETURNING id',
      [tenantId, f.name, f.team, f.title, f.employeeCode],
    )
  ).rows[0].id as string;
}

/**
 * Moves every row that points at `from` to `to` (logins excepted: a duplicate's login is switched off, not handed
 * over). Needs a role that may update `ticket_event`. A unique clash throws. Returns the rows moved per column.
 */
export async function movePersonRows(
  tx: Db,
  from: string,
  to: string,
): Promise<Record<string, number>> {
  const moved: Record<string, number> = {};
  for (const { table, column } of await personColumns(tx)) {
    if (table === 'login') continue;
    // Identifiers come from the catalogue, never from input.
    const n =
      (await tx.query(`UPDATE ${table} SET "${column}" = $2 WHERE "${column}" = $1`, [from, to]))
        .rowCount ?? 0;
    if (n > 0) moved[`${table}.${column}`] = n;
  }
  return moved;
}

/** People are never deleted: a folded or retired row is renamed and switched off, so a stored code still reads right. */
export async function retirePeople(tx: Db, ids: readonly string[], name: string): Promise<void> {
  await tx.query(
    'UPDATE person SET name = $2, pending = false, active = false, updated_at = now() WHERE id = ANY($1::uuid[])',
    [ids, name],
  );
}

export async function renamePerson(tx: Db, id: string, name: string): Promise<void> {
  await tx.query('UPDATE person SET name = $2, updated_at = now() WHERE id = $1', [id, name]);
}

export async function switchOffPerson(tx: Db, id: string): Promise<void> {
  await tx.query('UPDATE person SET active = false, updated_at = now() WHERE id = $1', [id]);
}

/** A login's new username and starting password; the person must choose their own at the next sign-in. */
export async function restartLogin(
  tx: Db,
  id: string,
  username: string,
  passwordHash: string,
): Promise<void> {
  await tx.query(
    `UPDATE login SET username = $2, password_hash = $3, must_change_password = true, disabled_at = NULL,
            updated_at = now() WHERE id = $1`,
    [id, username, passwordHash],
  );
}

export async function insertRollLogin(
  tx: Db,
  tenantId: string,
  l: { personId: string; username: string; role: string },
  passwordHash: string,
): Promise<void> {
  await tx.query(
    `INSERT INTO login (tenant_id, person_id, username, password_hash, role, shared, must_change_password)
     VALUES ($1, $2, $3, $4, $5, false, true)`,
    [tenantId, l.personId, l.username, passwordHash, l.role],
  );
}

export async function disableLogin(tx: Db, id: string): Promise<void> {
  await tx.query('UPDATE login SET disabled_at = now(), updated_at = now() WHERE id = $1', [id]);
}

/** A login made a person's becomes the shared login of a cell again: the app asks who is using it. */
export async function shareLogin(tx: Db, id: string, cell: string | null): Promise<void> {
  await tx.query(
    'UPDATE login SET person_id = NULL, shared = true, cell = $2, updated_at = now() WHERE id = $1',
    [id, cell],
  );
}
