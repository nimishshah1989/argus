import type { PoolClient } from 'pg';
import type { EngineData, PmDateRow, PmPlanRow } from '@uptimo/domain';
import { pmPlansForEngine } from '../plant/index.js';
import { pmDatesForEngine } from '../pm/index.js';

type Db = Pick<PoolClient, 'query'>;
type Row = Record<string, unknown>;

const text = (value: unknown): string | null => (value === null ? null : String(value));
const iso = (value: unknown): string | null =>
  value === null || value === undefined ? null : new Date(value as string | Date).toISOString();

const pmPlan = (row: Row): PmPlanRow => ({
  id: row.id as string,
  machineId: text(row.machine_id),
  category: text(row.category),
  intervalDays: row.interval_days as number | null,
  createdAt: iso(row.created_at)!,
  lastDoneOn: text(row.last_done_on),
  active: row.active as boolean,
  updatedAt: iso(row.updated_at)!,
});

/**
 * The full PM's planned dates, and the jobs of the other PM types so the full PM's compliance leaves them out: a weekly
 * PM of ten minutes would drown the figure (ADR 0278). `plans` are the full PM's alone.
 */
function fullPmDates(
  plans: readonly PmPlanRow[],
  dates: readonly PmDateRow[],
): Pick<EngineData, 'pmDates' | 'otherPmTickets'> {
  const full = new Set(plans.map((plan) => plan.id));
  return {
    pmDates: dates.filter((date) => full.has(date.planId)),
    otherPmTickets: dates.flatMap((date) =>
      full.has(date.planId) || date.ticketId === null ? [] : [date.ticketId],
    ),
  };
}

/** The full PM's plans and dates as the engine reads them, and the jobs of the other PM types. */
export async function loadPm(
  tx: Db,
): Promise<Pick<EngineData, 'pmPlans' | 'pmDates' | 'otherPmTickets'>> {
  const pmPlans = (await pmPlansForEngine(tx)).map(pmPlan);
  return { pmPlans, ...fullPmDates(pmPlans, await pmDatesForEngine(tx)) };
}
