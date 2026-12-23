import type { PoolClient } from 'pg';

type Db = Pick<PoolClient, 'query'>;

/** One PM of the plant's PM log as PM analytics reads it (ADR 0315): no text, no names. */
export interface PmResultRow {
  reportId: string;
  ticketId: string | null;
  ref: string | null;
  machineId: string;
  /** The report's day (a plant day). */
  date: string;
  /** The machine time the report records, else the hands-on time of its job; null when neither is above zero. */
  minutes: number | null;
  /** The checklist points of a PM filed in the app; null for a log line or a PM filed without a checklist. */
  points: { total: number; ticked: number } | null;
}

/**
 * The PMs reported between two plant days, both inclusive: a report a PM job filed (it carries `pm_report`, or its
 * ticket was raised as PM), or a line of the plant's own log coded PM. A cancelled job is left out; a job with
 * more than one report counts once, by its newest.
 */
export async function pmResultsBetween(
  tx: Db,
  tenantId: string,
  period: { from: string; to: string },
): Promise<PmResultRow[]> {
  const rows = (
    await tx.query(
      `SELECT DISTINCT ON (COALESCE(r.ticket_id, r.id))
              r.id, r.ticket_id, t.ref, r.machine_id, r.date::text AS date, r.downtime_min, t.active_min,
              (r.pm_report->>'total')::int AS total,
              jsonb_array_length(CASE WHEN jsonb_typeof(r.pm_report->'undone') = 'array'
                                      THEN r.pm_report->'undone' ELSE '[]'::jsonb END) AS undone
         FROM breakdown_report r
         LEFT JOIN ticket t ON t.tenant_id = r.tenant_id AND t.id = r.ticket_id
        WHERE r.tenant_id = $1 AND r.date BETWEEN $2::date AND $3::date
          AND (r.maint_code = 'PM' OR r.pm_report IS NOT NULL OR t.raised_channel = 'pm')
          AND (t.id IS NULL OR t.status <> 'cancelled')
        ORDER BY COALESCE(r.ticket_id, r.id), r.submitted_at DESC, r.id DESC`,
      [tenantId, period.from, period.to],
    )
  ).rows;
  return rows.map((row) => {
    const down = (row.downtime_min as number | null) ?? 0;
    const active = (row.active_min as number | null) ?? 0;
    const total = row.total as number | null;
    return {
      reportId: row.id as string,
      ticketId: (row.ticket_id as string | null) ?? null,
      ref: (row.ref as string | null) ?? null,
      machineId: row.machine_id as string,
      date: row.date as string,
      minutes: down > 0 ? down : active > 0 ? active : null,
      points:
        total === null || total <= 0
          ? null
          : { total, ticked: Math.max(0, total - Number(row.undone ?? 0)) },
    };
  });
}
