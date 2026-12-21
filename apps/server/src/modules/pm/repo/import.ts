import type { PoolClient } from 'pg';
import type { PmOccurrenceSource } from '@uptimo/shared';

/** The facts Bhavin's PM Plan sheet gives a date (ADR 0099). */
export interface PmSheetFacts {
  targetOn: string | null;
  machineShift: boolean;
  routine: boolean;
}

/**
 * Sets a stored date's sheet facts to the file's, whatever its state: they describe the date and change no workflow.
 * True when something changed.
 */
export async function setImportedFacts(
  client: PoolClient,
  input: { planId: string; machineId: string; plannedOn: string } & PmSheetFacts,
): Promise<boolean> {
  const rows = (
    await client.query(
      `UPDATE pm_occurrence SET target_on = $4, machine_shift = $5, routine = $6, updated_at = now()
        WHERE pm_plan_id = $1 AND machine_id = $2 AND planned_on = $3
          AND (target_on IS DISTINCT FROM $4::date OR machine_shift <> $5 OR routine <> $6) RETURNING id`,
      [
        input.planId,
        input.machineId,
        input.plannedOn,
        input.targetOn,
        input.machineShift,
        input.routine,
      ],
    )
  ).rows;
  return rows.length > 0;
}

/**
 * One dated visit from the workbook (`pnpm pm:dates`), in the state the sheet gives it: done (with its day), missed
 * (past and not done) or proposed. A day the plan already holds is left as it is; false then.
 */
export async function importOccurrence(
  client: PoolClient,
  tenantId: string,
  input: {
    planId: string;
    machineId: string;
    plannedOn: string;
    source: PmOccurrenceSource;
    state: 'done' | 'missed' | 'proposed';
    doneOn: string | null;
  } & PmSheetFacts,
): Promise<boolean> {
  const rows = (
    await client.query(
      `INSERT INTO pm_occurrence (tenant_id, pm_plan_id, machine_id, planned_on, source, state, done_on, target_on,
                                  machine_shift, routine)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
       ON CONFLICT ON CONSTRAINT pm_occurrence_plan_machine_day_unique DO NOTHING
       RETURNING id`,
      [
        tenantId,
        input.planId,
        input.machineId,
        input.plannedOn,
        input.source,
        input.state,
        input.state === 'done' ? input.doneOn : null,
        input.targetOn,
        input.machineShift,
        input.routine,
      ],
    )
  ).rows;
  return rows.length > 0;
}

/** One stored date of a machine, as the loader's replace mode compares it with the file. */
export interface HeldDate {
  id: string;
  planId: string;
  plannedOn: string;
  state: string;
  /** Proposed or notified, on or after `today`, with no job and no people: a date nobody has acted on. */
  replaceable: boolean;
}

/**
 * Every stored date of one machine, each marked replaceable or not (`pnpm pm:dates --replace`). Done, missed,
 * confirmed and locked dates, past dates and dates with a job or people on them are never replaceable.
 */
export async function heldDates(
  client: PoolClient,
  machineId: string,
  today: string,
): Promise<HeldDate[]> {
  const rows = (
    await client.query(
      `SELECT o.id, o.pm_plan_id, o.planned_on::text AS planned_on, o.state,
              (o.state IN ('proposed', 'notified') AND o.planned_on >= $2::date AND o.ticket_id IS NULL
                AND NOT EXISTS (SELECT 1 FROM pm_assignment a WHERE a.pm_occurrence_id = o.id)) AS replaceable
         FROM pm_occurrence o WHERE o.machine_id = $1 ORDER BY o.planned_on, o.id`,
      [machineId, today],
    )
  ).rows;
  return rows.map((row) => ({
    id: row.id as string,
    planId: row.pm_plan_id as string,
    plannedOn: row.planned_on as string,
    state: row.state as string,
    replaceable: row.replaceable as boolean,
  }));
}

/** Moves a replaceable date to the file's day; it goes back to proposed, as a fresh date production has not seen. */
export async function moveImportedDate(
  client: PoolClient,
  id: string,
  input: { plannedOn: string; source: PmOccurrenceSource },
): Promise<void> {
  await client.query(
    `UPDATE pm_occurrence SET planned_on = $2, source = $3, state = 'proposed', notified_at = NULL, updated_at = now()
      WHERE id = $1`,
    [id, input.plannedOn, input.source],
  );
}

/** Cancels a replaceable date the file no longer holds; the row stays, so its history does. */
export async function cancelImportedDate(client: PoolClient, id: string): Promise<void> {
  await client.query(
    `UPDATE pm_occurrence SET state = 'cancelled', updated_at = now() WHERE id = $1`,
    [id],
  );
}

/** Brings back a cancelled date the file holds again, as proposed. */
export async function restoreImportedDate(
  client: PoolClient,
  id: string,
  source: PmOccurrenceSource,
): Promise<void> {
  await client.query(
    `UPDATE pm_occurrence SET state = 'proposed', source = $2, notified_at = NULL, updated_at = now() WHERE id = $1`,
    [id, source],
  );
}

/**
 * Replace mode: a stored missed date the file now marks done becomes done on the file's day. True when it changed.
 * Nothing else in the past is rewritten.
 */
export async function markImportedDone(
  client: PoolClient,
  input: { machineId: string; plannedOn: string; doneOn: string },
): Promise<boolean> {
  const rows = (
    await client.query(
      `UPDATE pm_occurrence SET state = 'done', done_on = $3, updated_at = now()
        WHERE machine_id = $1 AND planned_on = $2 AND state = 'missed' RETURNING id`,
      [input.machineId, input.plannedOn, input.doneOn],
    )
  ).rows;
  return rows.length > 0;
}
