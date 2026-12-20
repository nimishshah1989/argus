import type { PoolClient } from 'pg';
import type { EditReportBody } from '@uptimo/shared';

type Edits = EditReportBody['report'];
type Role = 'done' | 'supported';

/** The report columns an edit may set, with the body's name for each (ADR 0214). */
const COLUMNS: ReadonlyArray<[keyof Edits, string]> = [
  ['date', 'date'],
  ['shiftCode', 'shift_code'],
  ['problem', 'problem'],
  ['observedBy', 'observed_by'],
  ['correctiveAction', 'corrective_action'],
  ['downtimeMin', 'downtime_min'],
  ['responseMin', 'response_min'],
  ['repairMin', 'repair_min'],
  ['breakdownCategory', 'breakdown_category'],
  ['maintCode', 'maint_code'],
  ['spareUsed', 'spare_used'],
];

/** The report an edit changes: the ticket's newest, locked for the edit; null when the ticket has none. */
export async function reportForEdit(
  tx: PoolClient,
  ticketId: string,
): Promise<Record<string, unknown> | null> {
  const row = (
    await tx.query(
      `SELECT id, date::text AS date, shift_code, problem, observed_by, corrective_action, downtime_min, response_min,
              repair_min, breakdown_category, maint_code, failure_component, spare_used
         FROM breakdown_report WHERE ticket_id = $1 ORDER BY submitted_at DESC LIMIT 1 FOR UPDATE`,
      [ticketId],
    )
  ).rows[0] as Record<string, unknown> | undefined;
  return row ?? null;
}

/** A blank text box is no text. */
const stored = (value: unknown): unknown =>
  typeof value === 'string' && value.trim() === '' ? null : value;

/**
 * Sets the columns the edit names and answers what each was and became. A code is the report's maintenance code and
 * its failure code both, as a close stores it (the database checks it against the plant's list).
 */
export async function updateReport(
  tx: PoolClient,
  report: Record<string, unknown>,
  edits: Edits,
): Promise<{ before: Record<string, unknown>; after: Record<string, unknown> }> {
  const before: Record<string, unknown> = {};
  const after: Record<string, unknown> = {};
  const sets: string[] = [];
  const values: unknown[] = [report.id];
  for (const [key, column] of COLUMNS) {
    if (edits[key] === undefined) continue;
    const next = stored(edits[key]);
    if (next === report[column]) continue;
    values.push(next);
    sets.push(`${column} = $${values.length}`);
    if (column === 'maint_code') sets.push(`failure_component = $${values.length}`);
    before[key] = report[column] ?? null;
    after[key] = next ?? null;
  }
  if (sets.length > 0) {
    await tx.query(
      `UPDATE breakdown_report SET ${sets.join(', ')}, updated_at = now() WHERE id = $1`,
      values,
    );
  }
  return { before, after };
}

/** The names on the report in one role, as it reads now (a name taken off is not on it). */
export async function namesOn(tx: PoolClient, reportId: string, role: Role): Promise<string[]> {
  const rows = await tx.query(
    `SELECT DISTINCT person_id FROM breakdown_report_person
      WHERE report_id = $1 AND role = $2 AND removed_at IS NULL ORDER BY person_id`,
    [reportId, role],
  );
  return rows.rows.map((row) => row.person_id as string);
}

/**
 * Makes the report's names in one role the list given: a name no longer wanted is marked taken off (never deleted,
 * migration 0009), a name put back loses its mark, a new name gets a row.
 */
export async function setNames(
  tx: PoolClient,
  input: { tenantId: string; reportId: string; role: Role; wanted: readonly string[] },
): Promise<void> {
  const { tenantId, reportId, role } = input;
  const wanted = new Set(input.wanted);
  await tx.query(
    `UPDATE breakdown_report_person SET removed_at = now(), updated_at = now()
      WHERE report_id = $1 AND role = $2 AND removed_at IS NULL AND NOT (person_id = ANY($3::uuid[]))`,
    [reportId, role, [...wanted]],
  );
  const on = new Set(await namesOn(tx, reportId, role));
  for (const personId of wanted) {
    if (on.has(personId)) continue;
    const back = await tx.query(
      `UPDATE breakdown_report_person SET removed_at = NULL, updated_at = now()
        WHERE id = (SELECT id FROM breakdown_report_person
                     WHERE report_id = $1 AND role = $2 AND person_id = $3 ORDER BY created_at LIMIT 1)`,
      [reportId, role, personId],
    );
    if (back.rowCount === 0) {
      await tx.query(
        'INSERT INTO breakdown_report_person (tenant_id, report_id, person_id, role) VALUES ($1, $2, $3, $4)',
        [tenantId, reportId, personId, role],
      );
    }
  }
}
