import type { PoolClient } from 'pg';

type Db = Pick<PoolClient, 'query'>;
type Row = Record<string, unknown>;

/**
 * The ticket rows the insight layer reads (docs/plan/insights.md): the stored time split the engine's ticket read
 * leaves out. No problem text, notes or names.
 */
export async function ticketsForInsights(tx: Db): Promise<Row[]> {
  return (
    await tx.query(
      `SELECT id, ref, kind, status, machine_id, reported_at, closed_at, raised_channel, response_min,
              active_min, wait_min, vendor_min, handover_wait_min, downtime_min, repair_min, transfers,
              task_expected_on::text AS task_expected_on
         FROM ticket WHERE parent_id IS NULL ORDER BY reported_at, id`,
    )
  ).rows;
}

/** The history lines the insights time waits and disputes by: pauses with their reason, resumes, closes, cancels and restores, disputes. */
export async function eventsForInsights(tx: Db): Promise<Row[]> {
  return (
    await tx.query(
      `SELECT ticket_id, type, at, COALESCE(payload->>'reason', text) AS reason,
              (payload->>'isVendor')::boolean AS is_vendor
         FROM ticket_event
        WHERE type IN ('pause', 'resume', 'close', 'cancel', 'restore', 'handback_dispute')
        ORDER BY ticket_id, seq`,
    )
  ).rows;
}

/** The breakdown reports with the four failure codes and a PM job's readings, which the engine's read leaves out. */
export async function reportsForInsights(tx: Db): Promise<Row[]> {
  return (
    await tx.query(
      `SELECT r.id, r.ticket_id, r.machine_id, r.date::text AS date, r.shift_code, r.problem, r.corrective_action,
              r.downtime_min, r.response_min, r.breakdown_category, r.maint_code, r.spare_used, r.spare_cost,
              r.failure_component, r.failure_mode, r.failure_cause, r.failure_action,
              r.pm_report->'readings' AS readings,
              COALESCE(array_agg(p.person_id ORDER BY p.person_id) FILTER (WHERE p.role = 'done'), '{}') AS done_by
         FROM breakdown_report r LEFT JOIN breakdown_report_person p ON p.report_id = r.id
        GROUP BY r.id ORDER BY r.date, r.id`,
    )
  ).rows;
}
