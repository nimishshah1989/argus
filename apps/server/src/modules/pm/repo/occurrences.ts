import type { PoolClient } from 'pg';
import type { PmDateRow } from '@uptimo/domain';
import type { PmOccurrenceFacts } from '@uptimo/domain/pm-lifecycle';
import {
  PM_OCCURRENCE_OPEN_STATES,
  type PmOccurrenceSource,
  type PmOccurrenceState,
} from '@uptimo/shared';

type Db = Pick<PoolClient, 'query'>;

/** One planned PM date as stored: the lifecycle facts plus what it is a date of. */
export interface OccurrenceRow extends PmOccurrenceFacts {
  id: string;
  planId: string;
  machineId: string;
  source: PmOccurrenceSource;
  /** The PM Plan sheet's facts of the date (ADR 0099). */
  targetOn: string | null;
  machineShift: boolean;
  routine: boolean;
}

const COLUMNS = `id, pm_plan_id, machine_id, planned_on::text AS planned_on, source, state, notified_at,
  confirmed_at, confirmed_by_person_id, locked_at, done_on::text AS done_on, ticket_id, target_on::text AS target_on,
  machine_shift, routine`;

const date = (value: unknown): Date | null =>
  value == null ? null : new Date(value as string | number | Date);

function toRow(row: Record<string, unknown>): OccurrenceRow {
  return {
    id: row.id as string,
    planId: row.pm_plan_id as string,
    machineId: row.machine_id as string,
    plannedOn: row.planned_on as string,
    source: row.source as PmOccurrenceSource,
    state: row.state as PmOccurrenceState,
    notifiedAt: date(row.notified_at),
    confirmedAt: date(row.confirmed_at),
    confirmedByPersonId: (row.confirmed_by_person_id as string | null) ?? null,
    lockedAt: date(row.locked_at),
    doneOn: (row.done_on as string | null) ?? null,
    ticketId: (row.ticket_id as string | null) ?? null,
    targetOn: (row.target_on as string | null) ?? null,
    machineShift: row.machine_shift === true,
    routine: row.routine === true,
  };
}

const rowsOf = (rows: unknown[]): OccurrenceRow[] =>
  rows.map((row) => toRow(row as Record<string, unknown>));

/** One date, with its row locked for the rest of the transaction when a move is coming. */
export async function occurrenceById(
  tx: Db,
  tenantId: string,
  id: string,
  lock?: 'update',
): Promise<OccurrenceRow | null> {
  const rows = (
    await tx.query(
      `SELECT ${COLUMNS} FROM pm_occurrence WHERE tenant_id = $1 AND id = $2${
        lock === 'update' ? ' FOR UPDATE' : ''
      }`,
      [tenantId, id],
    )
  ).rows;
  return rowsOf(rows)[0] ?? null;
}

/** The date a PM job belongs to, locked: what the job's own close or cancel moves. */
export async function occurrenceOfTicket(
  tx: Db,
  tenantId: string,
  ticketId: string,
): Promise<OccurrenceRow | null> {
  const rows = (
    await tx.query(
      `SELECT ${COLUMNS} FROM pm_occurrence WHERE tenant_id = $1 AND ticket_id = $2 FOR UPDATE`,
      [tenantId, ticketId],
    )
  ).rows;
  return rowsOf(rows)[0] ?? null;
}

/** The dates with these ids, without a lock, by planned day. */
export async function occurrencesByIds(
  tx: Db,
  tenantId: string,
  ids: readonly string[],
): Promise<OccurrenceRow[]> {
  if (ids.length === 0) return [];
  const rows = (
    await tx.query(
      `SELECT ${COLUMNS} FROM pm_occurrence
        WHERE tenant_id = $1 AND id = ANY($2::uuid[]) ORDER BY planned_on, id`,
      [tenantId, ids],
    )
  ).rows;
  return rowsOf(rows);
}

export interface OccurrenceFilter {
  from?: string;
  to?: string;
  state?: PmOccurrenceState;
  machineId?: string;
}

/** The plant's dates by planned day, both ends inclusive; at most 2,000, which is years of one plant's plan. */
export async function listOccurrences(
  tx: Db,
  tenantId: string,
  filter: OccurrenceFilter,
): Promise<OccurrenceRow[]> {
  const rows = (
    await tx.query(
      `SELECT ${COLUMNS} FROM pm_occurrence
        WHERE tenant_id = $1
          AND ($2::date IS NULL OR planned_on >= $2::date)
          AND ($3::date IS NULL OR planned_on <= $3::date)
          AND ($4::text IS NULL OR state = $4::text)
          AND ($5::uuid IS NULL OR machine_id = $5::uuid)
        ORDER BY planned_on, id
        LIMIT 2000`,
      [
        tenantId,
        filter.from ?? null,
        filter.to ?? null,
        filter.state ?? null,
        filter.machineId ?? null,
      ],
    )
  ).rows;
  return rowsOf(rows);
}

/**
 * The open dates the daily run looks at, locked in a fixed order: every one planned on or before `through`. A date
 * further ahead than the notice window has nothing to do today.
 */
export async function openOccurrencesThrough(
  tx: Db,
  tenantId: string,
  through: string,
): Promise<OccurrenceRow[]> {
  const rows = (
    await tx.query(
      `SELECT ${COLUMNS} FROM pm_occurrence
        WHERE tenant_id = $1 AND state = ANY($2::text[]) AND planned_on <= $3::date
        ORDER BY planned_on, id
        FOR UPDATE`,
      [tenantId, PM_OCCURRENCE_OPEN_STATES, through],
    )
  ).rows;
  return rowsOf(rows);
}

/** Every date planned between two days, both inclusive, whatever its state: what the PM figures of a period read. */
export async function occurrencesPlannedBetween(
  tx: Db,
  tenantId: string,
  range: { from: string; to: string },
): Promise<OccurrenceRow[]> {
  const rows = (
    await tx.query(
      `SELECT ${COLUMNS} FROM pm_occurrence
        WHERE tenant_id = $1 AND planned_on BETWEEN $2::date AND $3::date
        ORDER BY planned_on, id`,
      [tenantId, range.from, range.to],
    )
  ).rows;
  return rowsOf(rows);
}

/** The open dates planned before `day`, oldest first, without a lock: the overdue list. */
export async function openOccurrencesBefore(
  tx: Db,
  tenantId: string,
  day: string,
): Promise<OccurrenceRow[]> {
  const rows = (
    await tx.query(
      `SELECT ${COLUMNS} FROM pm_occurrence
        WHERE tenant_id = $1 AND state = ANY($2::text[]) AND planned_on < $3::date
        ORDER BY planned_on, id`,
      [tenantId, PM_OCCURRENCE_OPEN_STATES, day],
    )
  ).rows;
  return rowsOf(rows);
}

/** The machines among `machineIds` that have an open planned PM date: `pm.generate` leaves them alone. */
export async function machinesWithOpenOccurrence(
  tx: Db,
  tenantId: string,
  machineIds: readonly string[],
): Promise<Set<string>> {
  if (machineIds.length === 0) return new Set();
  const rows = (
    await tx.query(
      `SELECT DISTINCT machine_id FROM pm_occurrence
        WHERE tenant_id = $1 AND state = ANY($2::text[]) AND machine_id = ANY($3::uuid[])`,
      [tenantId, PM_OCCURRENCE_OPEN_STATES, machineIds],
    )
  ).rows;
  return new Set(rows.map((row) => row.machine_id as string));
}

/**
 * Every planned PM date of the plant, oldest first, as the figures engine judges them (ADR 0148). Read inside the
 * tenant's transaction, so row security keeps it to the one plant.
 */
export async function pmDatesForEngine(tx: Db): Promise<PmDateRow[]> {
  const rows = (
    await tx.query(
      `SELECT id, pm_plan_id, machine_id, planned_on::text AS planned_on, source, state, done_on::text AS done_on,
              ticket_id, target_on::text AS target_on, machine_shift, routine
         FROM pm_occurrence ORDER BY planned_on, id`,
    )
  ).rows;
  return rows.map((row) => ({
    id: row.id as string,
    planId: row.pm_plan_id as string,
    machineId: row.machine_id as string,
    plannedOn: row.planned_on as string,
    source: row.source as string,
    state: row.state as PmOccurrenceState,
    doneOn: (row.done_on as string | null) ?? null,
    ticketId: (row.ticket_id as string | null) ?? null,
    target: (row.target_on as string | null) ?? null,
    machineShift: row.machine_shift === true,
    routine: row.routine === true,
  }));
}

/** Each machine's newest done PM date among `machineIds`; a machine with none is absent. */
export async function lastDoneByMachine(
  tx: Db,
  tenantId: string,
  machineIds: readonly string[],
): Promise<Map<string, string>> {
  if (machineIds.length === 0) return new Map();
  const rows = (
    await tx.query(
      `SELECT machine_id, max(done_on)::text AS done_on FROM pm_occurrence
        WHERE tenant_id = $1 AND state = 'done' AND done_on IS NOT NULL AND machine_id = ANY($2::uuid[])
        GROUP BY machine_id`,
      [tenantId, machineIds],
    )
  ).rows;
  return new Map(rows.map((row) => [row.machine_id as string, row.done_on as string]));
}

/** The jobs among `ticketIds` that a planned PM date already holds, whatever the date's state. */
export async function ticketsWithDate(
  tx: Db,
  tenantId: string,
  ticketIds: readonly string[],
): Promise<Set<string>> {
  if (ticketIds.length === 0) return new Set();
  const rows = (
    await tx.query(
      `SELECT ticket_id FROM pm_occurrence WHERE tenant_id = $1 AND ticket_id = ANY($2::uuid[])`,
      [tenantId, ticketIds],
    )
  ).rows;
  return new Set(rows.map((row) => row.ticket_id as string));
}

/** A new date in `proposed`; null when the plan already has this machine on this day. */
export async function insertOccurrence(
  tx: Db,
  tenantId: string,
  input: { planId: string; machineId: string; plannedOn: string; source: PmOccurrenceSource },
): Promise<OccurrenceRow | null> {
  const rows = (
    await tx.query(
      `INSERT INTO pm_occurrence (tenant_id, pm_plan_id, machine_id, planned_on, source)
       VALUES ($1, $2, $3, $4, $5)
       ON CONFLICT ON CONSTRAINT pm_occurrence_plan_machine_day_unique DO NOTHING
       RETURNING ${COLUMNS}`,
      [tenantId, input.planId, input.machineId, input.plannedOn, input.source],
    )
  ).rows;
  return rowsOf(rows)[0] ?? null;
}

/** Whether the plan already has this machine on this day, on a date other than `exceptId`. */
export async function dayTaken(
  tx: Db,
  tenantId: string,
  occ: { id: string; planId: string; machineId: string },
  plannedOn: string,
): Promise<boolean> {
  const found = await tx.query(
    `SELECT 1 FROM pm_occurrence
      WHERE tenant_id = $1 AND pm_plan_id = $2 AND machine_id = $3 AND planned_on = $4::date AND id <> $5`,
    [tenantId, occ.planId, occ.machineId, plannedOn, occ.id],
  );
  return found.rows.length > 0;
}

/** Stores the facts a move produced. The caller holds the row's lock and has asked the lifecycle rule. */
export async function saveOccurrence(
  tx: Db,
  tenantId: string,
  id: string,
  next: PmOccurrenceFacts,
): Promise<void> {
  await tx.query(
    `UPDATE pm_occurrence
        SET state = $3, planned_on = $4, notified_at = $5, confirmed_at = $6, confirmed_by_person_id = $7,
            locked_at = $8, done_on = $9, ticket_id = $10, updated_at = now()
      WHERE tenant_id = $1 AND id = $2`,
    [
      tenantId,
      id,
      next.state,
      next.plannedOn,
      next.notifiedAt,
      next.confirmedAt,
      next.confirmedByPersonId,
      next.lockedAt,
      next.doneOn,
      next.ticketId,
    ],
  );
}

const DAY_UNIQUE = 'pm_occurrence_plan_machine_day_unique';

/**
 * `saveOccurrence` for a move to another day: false when the plan already has this machine on that day. `dayTaken`
 * answers that for the rows it can see; a date another request is putting on the same day at the same moment is seen
 * only by the table's unique key, so the write runs under a savepoint and the transaction stays usable. The day it
 * moved from becomes its target day unless it has one (ADR 0096): the day it was due stays, so lateness still shows.
 */
export async function saveOccurrenceDay(
  tx: Db,
  tenantId: string,
  move: { id: string; fromDay: string },
  next: PmOccurrenceFacts,
): Promise<boolean> {
  const { id, fromDay } = move;
  await tx.query('SAVEPOINT pm_occurrence_day');
  try {
    await saveOccurrence(tx, tenantId, id, next);
    await tx.query(
      'UPDATE pm_occurrence SET target_on = COALESCE(target_on, $3::date) WHERE tenant_id = $1 AND id = $2',
      [tenantId, id, fromDay],
    );
  } catch (error) {
    if ((error as { constraint?: string }).constraint !== DAY_UNIQUE) throw error;
    await tx.query('ROLLBACK TO SAVEPOINT pm_occurrence_day');
    return false;
  }
  await tx.query('RELEASE SAVEPOINT pm_occurrence_day');
  return true;
}

/** The planned date a PM job belongs to, without a lock; null for a job raised with no PM date. */
export async function occurrenceIdOfTicket(
  tx: Db,
  tenantId: string,
  ticketId: string,
): Promise<string | null> {
  const rows = (
    await tx.query('SELECT id FROM pm_occurrence WHERE tenant_id = $1 AND ticket_id = $2', [
      tenantId,
      ticketId,
    ])
  ).rows as { id: string }[];
  return rows[0]?.id ?? null;
}

/** The day a PM job was planned for, as its form prints it ("Plan Date"); null for a job with no PM date. */
export async function plannedOnOfTicket(
  tx: Db,
  tenantId: string,
  ticketId: string,
): Promise<string | null> {
  const row = (
    await tx.query(
      `SELECT planned_on::text AS planned_on FROM pm_occurrence
       WHERE tenant_id = $1 AND ticket_id = $2 ORDER BY planned_on DESC LIMIT 1`,
      [tenantId, ticketId],
    )
  ).rows[0] as { planned_on: string } | undefined;
  return row?.planned_on ?? null;
}
