import type { PoolClient } from 'pg';
import type { PmAssignmentRole, PmBlocksPort } from '@uptimo/shared';

type Db = Pick<PoolClient, 'query'>;

export interface AssignmentRow {
  occurrenceId: string;
  personId: string;
  role: PmAssignmentRole;
}

/** The people planned on these dates, primary first. */
export async function assignmentsOf(
  tx: Db,
  tenantId: string,
  occurrenceIds: readonly string[],
): Promise<AssignmentRow[]> {
  if (occurrenceIds.length === 0) return [];
  const rows = (
    await tx.query(
      `SELECT pm_occurrence_id, person_id, role FROM pm_assignment
        WHERE tenant_id = $1 AND pm_occurrence_id = ANY($2::uuid[])
        ORDER BY pm_occurrence_id, role, created_at, person_id`,
      [tenantId, occurrenceIds],
    )
  ).rows;
  return rows.map((row) => ({
    occurrenceId: row.pm_occurrence_id as string,
    personId: row.person_id as string,
    role: row.role as PmAssignmentRole,
  }));
}

/** The people put on the planned date a PM job was raised from, primary first; none for a job without one. */
export async function plannedPeopleOfTicket(
  tx: Db,
  tenantId: string,
  ticketId: string,
): Promise<string[]> {
  const rows = (
    await tx.query(
      `SELECT a.person_id FROM pm_assignment a
         JOIN pm_occurrence o ON o.tenant_id = a.tenant_id AND o.id = a.pm_occurrence_id
        WHERE a.tenant_id = $1 AND o.ticket_id = $2
        ORDER BY a.role, a.created_at, a.person_id`,
      [tenantId, ticketId],
    )
  ).rows;
  return rows.map((row) => row.person_id as string);
}

/**
 * One writer at a time per plant day: two requests putting the same person on two PMs of one day cannot both pass
 * the check below. Held to the end of the transaction.
 */
export async function lockAssignmentDay(tx: Db, tenantId: string, day: string): Promise<void> {
  await tx.query('SELECT pg_advisory_xact_lock(hashtextextended($1, 0))', [
    `pm-assign:${tenantId}:${day}`,
  ]);
}

/** The people among `personIds` already planned on another confirmed or locked PM of that day. */
export async function busyElsewhere(
  tx: Db,
  tenantId: string,
  q: { occurrenceId: string; day: string; personIds: readonly string[] },
): Promise<string[]> {
  if (q.personIds.length === 0) return [];
  const rows = (
    await tx.query(
      `SELECT DISTINCT a.person_id FROM pm_assignment a
         JOIN pm_occurrence o ON o.tenant_id = a.tenant_id AND o.id = a.pm_occurrence_id
        WHERE a.tenant_id = $1 AND o.planned_on = $2::date AND o.id <> $3
          AND o.state IN ('confirmed', 'locked') AND a.person_id = ANY($4::uuid[])
        ORDER BY a.person_id`,
      [tenantId, q.day, q.occurrenceId, q.personIds],
    )
  ).rows;
  return rows.map((row) => row.person_id as string);
}

/** Replaces the list of one date: the rows that are gone are deleted, the rest written with their role. */
export async function replaceAssignments(
  tx: Db,
  tenantId: string,
  occurrenceId: string,
  list: readonly { personId: string; role: PmAssignmentRole }[],
): Promise<void> {
  await tx.query(
    `DELETE FROM pm_assignment
      WHERE tenant_id = $1 AND pm_occurrence_id = $2 AND NOT (person_id = ANY($3::uuid[]))`,
    [tenantId, occurrenceId, list.map((a) => a.personId)],
  );
  if (list.length === 0) return;
  await tx.query(
    `INSERT INTO pm_assignment (tenant_id, pm_occurrence_id, person_id, role)
     SELECT $1, $2, u.p, u.r FROM unnest($3::uuid[], $4::text[]) AS u(p, r)
     ON CONFLICT ON CONSTRAINT pm_assignment_once
       DO UPDATE SET role = EXCLUDED.role, updated_at = now()
       WHERE pm_assignment.role <> EXCLUDED.role`,
    [tenantId, occurrenceId, list.map((a) => a.personId), list.map((a) => a.role)],
  );
}

/**
 * The planner's read (`PmBlocksPort`, ADR 0095): who is taken by a planned PM on which day. Only a date that is
 * confirmed or locked blocks a person; a date still being agreed, done, missed or cancelled does not.
 */
export const pmBlocks: PmBlocksPort = async (tx, tenantId, q) => {
  const result = await tx.query(
    `SELECT a.person_id, o.planned_on::text AS day, o.id, o.machine_id, a.role
       FROM pm_assignment a
       JOIN pm_occurrence o ON o.tenant_id = a.tenant_id AND o.id = a.pm_occurrence_id
      WHERE a.tenant_id = $1 AND o.state IN ('confirmed', 'locked')
        AND o.planned_on BETWEEN $2::date AND $3::date
      ORDER BY o.planned_on, o.id, a.role, a.person_id`,
    [tenantId, q.from, q.to],
  );
  return (result.rows as Record<string, unknown>[]).map((row) => ({
    personId: row.person_id as string,
    day: row.day as string,
    occurrenceId: row.id as string,
    machineId: row.machine_id as string,
    role: row.role as PmAssignmentRole,
  }));
};

/**
 * For each given date, the people on it who are also on another confirmed or locked PM of the same day (ADR 0096:
 * a moved date keeps its people, and the page warns about these).
 */
export async function busyOnSameDay(
  tx: Db,
  tenantId: string,
  occurrenceIds: readonly string[],
): Promise<{ occurrenceId: string; personId: string }[]> {
  if (occurrenceIds.length === 0) return [];
  const rows = await tx.query(
    `SELECT DISTINCT a.pm_occurrence_id::text AS occ, a.person_id::text AS person
       FROM pm_assignment a
       JOIN pm_occurrence o ON o.tenant_id = a.tenant_id AND o.id = a.pm_occurrence_id
       JOIN pm_occurrence other ON other.tenant_id = o.tenant_id AND other.planned_on = o.planned_on
            AND other.id <> o.id AND other.state IN ('confirmed', 'locked')
       JOIN pm_assignment b ON b.tenant_id = other.tenant_id AND b.pm_occurrence_id = other.id
            AND b.person_id = a.person_id
      WHERE a.tenant_id = $1 AND a.pm_occurrence_id = ANY($2::uuid[])`,
    [tenantId, occurrenceIds],
  );
  return rows.rows.map((row) => ({
    occurrenceId: row.occ as string,
    personId: row.person as string,
  }));
}
