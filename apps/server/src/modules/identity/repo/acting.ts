import type { Pool, PoolClient } from 'pg';
import { withTenant } from '@uptimo/db';

const NOT_VENDOR = ['maintenance', 'production'] as const;
const TEAMS_BY_ROLE: Record<string, readonly string[]> = {
  operator: ['production'],
  technician: ['maintenance'],
  supervisor: NOT_VENDOR,
  head: NOT_VENDOR,
  plant_head: NOT_VENDOR,
  // a kiosk board phone is no less open than before; an admin phone chooses nobody (the API refuses a shared admin)
  board: NOT_VENDOR,
};

/**
 * The teams whose people a shared phone of this role may be used by (DOMAIN §3: "the plant's active people for that
 * team"). A floor phone is used by production, a maintenance phone by maintenance, a supervisor's, head's or board phone by
 * either; a vendor is never chosen on a shared phone, and a role with no entry (admin) chooses nobody.
 * The one rule behind the list a phone is shown and the check on the choice.
 */
export const actingTeams = (role: string): readonly string[] => TEAMS_BY_ROLE[role] ?? [];

const SEATS = ['admin', 'board'] as const;
/**
 * Whose own sign-in is a seat nobody stands behind on this phone: the admin's and the live board's on every phone,
 * and the plant head's on a floor or a maintenance phone, which is for the people who do the work there. Someone with
 * no sign-in of their own, or with another one too, is always listed.
 */
const seatsOffPhone = (role: string): readonly string[] =>
  role === 'operator' || role === 'technician' ? [...SEATS, 'plant_head'] : SEATS;

export interface ActingChoice {
  id: string;
  name: string;
  team: string;
  /** The person's cell is the phone's cell: listed first, so a cell phone opens on its own crew. */
  inCell: boolean;
}

/** A cell as typed, reduced to its number or name: "Cell 03", "cell3" and "3" are one cell. */
const CELL_KEY = (column: string) =>
  `NULLIF(ltrim(regexp_replace(regexp_replace(lower(${column}), '^\\s*cell', ''), '[^a-z0-9]', '', 'g'), '0'), '')`;

/**
 * The people a shared phone of this role may choose: active, of its teams, no office seat (`seatsOffPhone`). Names and teams only. A phone with a cell
 * lists the people of that cell first, then everyone else it may choose: a fitter covering another cell still signs in.
 */
export async function listActingChoices(
  pool: Pool,
  tenantId: string,
  role: string,
  cell: string | null = null,
): Promise<ActingChoice[]> {
  const result = await withTenant(pool, tenantId, (client) =>
    client.query(
      `SELECT p.id, p.name, p.team, (${CELL_KEY('p.cell')} = ${CELL_KEY('$2::text')}) IS TRUE AS "inCell"
         FROM person p WHERE active AND team = ANY($1::text[])
          AND (NOT EXISTS (SELECT 1 FROM login l WHERE l.person_id = p.id AND NOT l.shared)
               OR EXISTS (SELECT 1 FROM login l WHERE l.person_id = p.id AND NOT l.shared
                             AND NOT (l.role = ANY($3::text[]))))
        ORDER BY "inCell" DESC, p.name`,
      [actingTeams(role), cell, seatsOffPhone(role)],
    ),
  );
  return result.rows;
}

/** Whether the phone may choose this person: whoever is listed can be chosen, and nobody else can. */
export async function mayChoose(
  pool: Pool,
  phone: { tenantId: string; role: string },
  personId: string,
): Promise<boolean> {
  const choices = await listActingChoices(pool, phone.tenantId, phone.role);
  return choices.some((person) => person.id === personId.toLowerCase());
}

/**
 * The people using a shared phone of this role right now, one entry each: the person chosen on a live sign-in of an
 * enabled shared login, who is on and of a team the role serves (the rule `authenticate` applies to every call).
 * `cell` keeps the phones of that cell and the phones with no cell, which cover every cell; left out, every phone.
 * A message goes to a person, and a shared phone is registered for the person using it, so this is how an alert
 * reaches a cell's shared login. A phone with nobody chosen is not a person and is never named.
 */
export async function peopleOnSharedPhones(
  tx: Pick<PoolClient, 'query'>,
  tenantId: string,
  role: string,
  cell?: string | null,
): Promise<string[]> {
  const rows = (
    await tx.query(
      `SELECT DISTINCT p.id
         FROM session s
         JOIN login l ON l.tenant_id = s.tenant_id AND l.id = s.login_id
         JOIN person p ON p.tenant_id = s.tenant_id AND p.id = s.acting_person_id
        WHERE s.tenant_id = $1 AND s.revoked_at IS NULL AND s.expires_at > now()
          AND l.shared AND l.disabled_at IS NULL AND l.role = $2
          AND p.active AND p.team = ANY($3::text[])
          AND ($4::boolean IS NOT TRUE OR l.cell IS NULL OR l.cell = $5::text)
        ORDER BY p.id`,
      [tenantId, role, actingTeams(role), cell !== undefined, cell ?? null],
    )
  ).rows;
  return rows.map((row) => row.id as string);
}
