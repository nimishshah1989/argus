import type { PoolClient } from 'pg';
import { PM_OCCURRENCE_OPEN_STATES } from '@uptimo/shared';
import { COLUMNS, toRow, type OccurrenceRow } from './occurrences.js';

type Db = Pick<PoolClient, 'query'>;

/** What the planner of the other PM types knows of one plan's dates (ADR 0278). */
export interface TypeDates {
  /** Whether a date is still to be done. */
  open: boolean;
  /** Open dates production has not agreed to yet. */
  unagreed: OccurrenceRow[];
  /** The newest day that was planned and is over: done, missed or cancelled. */
  lastEnded: string | null;
  /** Open dates nobody has touched: put there by the planner, no answer, no people and no job. */
  untouched: OccurrenceRow[];
}

/** The dates of the plans with these ids, by plan, locked for the planner. */
export async function typeDates(
  tx: Db,
  tenantId: string,
  planIds: readonly string[],
): Promise<Map<string, TypeDates>> {
  const known = new Map<string, TypeDates>();
  if (planIds.length === 0) return known;
  const rows = (
    await tx.query(
      `SELECT ${COLUMNS},
              EXISTS (SELECT 1 FROM pm_assignment a WHERE a.pm_occurrence_id = pm_occurrence.id) AS has_people
         FROM pm_occurrence WHERE tenant_id = $1 AND pm_plan_id = ANY($2::uuid[])
        ORDER BY planned_on, id FOR UPDATE`,
      [tenantId, planIds],
    )
  ).rows as Record<string, unknown>[];
  for (const raw of rows) {
    const row = toRow(raw);
    const seen = known.get(row.planId) ?? {
      open: false,
      unagreed: [],
      lastEnded: null,
      untouched: [],
    };
    known.set(row.planId, seen);
    if (!(PM_OCCURRENCE_OPEN_STATES as readonly string[]).includes(row.state)) {
      seen.lastEnded = row.plannedOn;
      continue;
    }
    seen.open = true;
    if (row.state === 'proposed' || row.state === 'notified') seen.unagreed.push(row);
    const alone = row.source === 'rule' && row.ticketId === null && raw.has_people !== true;
    if (alone && row.confirmedByPersonId === null) seen.untouched.push(row);
  }
  return known;
}

/** The days that hold an open full PM of any machine. */
export async function fullPmDays(
  tx: Db,
  tenantId: string,
  typedPlanIds: readonly string[],
): Promise<Set<string>> {
  const rows = (
    await tx.query(
      `SELECT DISTINCT planned_on::text AS day FROM pm_occurrence
        WHERE tenant_id = $1 AND state = ANY($2::text[]) AND NOT (pm_plan_id = ANY($3::uuid[]))`,
      [tenantId, PM_OCCURRENCE_OPEN_STATES, typedPlanIds],
    )
  ).rows;
  return new Set(rows.map((row) => row.day as string));
}

/** The first open date of every plan on these machines. */
export async function firstOpenDates(
  tx: Db,
  tenantId: string,
  machineIds: readonly string[],
): Promise<OccurrenceRow[]> {
  const rows = (
    await tx.query(
      `SELECT DISTINCT ON (machine_id, pm_plan_id) ${COLUMNS} FROM pm_occurrence
        WHERE tenant_id = $1 AND state = ANY($2::text[]) AND machine_id = ANY($3::uuid[])
        ORDER BY machine_id, pm_plan_id, planned_on, id`,
      [tenantId, PM_OCCURRENCE_OPEN_STATES, machineIds],
    )
  ).rows as Record<string, unknown>[];
  return rows.map(toRow);
}
