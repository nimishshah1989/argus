import type { PoolClient } from 'pg';

import { NOT_A_TASK } from './analytics.js';

type Db = Pick<PoolClient, 'query'>;
type Row = Record<string, unknown>;

/**
 * What the Work Flow page reads (ADR 0110), for a window of instants: the tickets raised in it, the ones any work
 * stretch in it belongs to, everything still in progress, and breakdowns closed in the last week whose sign-off
 * production has not answered. No problem text, notes or names leave here: a ticket is its reference and its place.
 */
// Plant tasks are left out (ADR 0450): Work Flow's figures are maintenance work on machines.
const TICKET_IDS = `
  SELECT id FROM ticket WHERE ${NOT_A_TASK} AND id IN (
    SELECT id FROM ticket WHERE reported_at >= $1 AND reported_at < $2
    UNION SELECT id FROM ticket WHERE status IN ('open', 'working', 'waiting')
    UNION SELECT ticket_id FROM work_segment WHERE started_at < $2 AND COALESCE(ended_at, now()) > $1
    UNION SELECT id FROM ticket WHERE status = 'closed' AND closed_at > now() - interval '7 days')`;

export async function ticketsForWorkFlow(tx: Db, from: Date, to: Date): Promise<Row[]> {
  return (
    await tx.query(
      `SELECT t.id, t.ref, t.kind, t.status, t.raised_channel, t.machine_id,
              COALESCE(t.machine_snapshot->>'code', t.location, '') AS place,
              t.machine_snapshot->>'category' AS category,
              t.reported_at, t.closed_at, t.response_min, t.active_min, t.wait_min, t.vendor_min,
              t.handover_wait_min, t.downtime_min, t.transfers, t.wait_reason, t.wait_since,
              t.assigned_to_person_id,
              (SELECT c.at FROM ticket_event c
                WHERE c.ticket_id = t.id AND c.type = 'close' AND c.payload->>'handbackRequested' = 'true'
                  AND t.status = 'closed' AND t.closed_at > now() - interval '7 days'
                  AND NOT EXISTS (SELECT 1 FROM ticket_event a
                                   WHERE a.ticket_id = t.id AND a.seq > c.seq
                                     AND a.type IN ('handback_confirm', 'handback_dispute'))
                ORDER BY c.seq DESC LIMIT 1) AS handback_since
         FROM ticket t WHERE t.id IN (${TICKET_IDS}) ORDER BY t.reported_at, t.id`,
      [from, to],
    )
  ).rows;
}

/** Every work stretch of those tickets, so a crew job and who started it are known even when a stretch lies outside the window. */
export async function stretchesForWorkFlow(tx: Db, from: Date, to: Date): Promise<Row[]> {
  return (
    await tx.query(
      `SELECT person_id, ticket_id, role, started_at, ended_at, end_reason
         FROM work_segment WHERE ticket_id IN (${TICKET_IDS}) ORDER BY started_at, id`,
      [from, to],
    )
  ).rows;
}

/** The history lines of those tickets that say when work stopped and went on: a pause carries its reason code. */
export async function eventsForWorkFlow(tx: Db, from: Date, to: Date): Promise<Row[]> {
  return (
    await tx.query(
      `SELECT ticket_id, type, at, payload->>'reason' AS reason
         FROM ticket_event
        WHERE ticket_id IN (${TICKET_IDS})
          AND type IN ('pause', 'resume', 'transfer', 'close', 'cancel', 'restore')
        ORDER BY ticket_id, seq`,
      [from, to],
    )
  ).rows;
}

/** The plant months (`YYYY-MM`) with a breakdown raised in the app, oldest first, for the month picker. */
export async function liveBreakdownMonths(
  tx: Db,
  channels: readonly string[],
  timeZone: string,
): Promise<string[]> {
  const rows = (
    await tx.query(
      `SELECT DISTINCT to_char(reported_at AT TIME ZONE $2, 'YYYY-MM') AS month
         FROM ticket WHERE kind = 'stopped' AND raised_channel = ANY($1) ORDER BY 1`,
      [channels, timeZone],
    )
  ).rows;
  return rows.map((row) => row.month as string);
}

/**
 * Response and hands-on repair per breakdown (Bhaven's review rows 10 and 19): breakdowns reported in the window on one
 * of the given machines (the plant module picks them by segment), with their stored clock minutes. A row loaded from the old log has no clock times
 * and carries nulls, which the averages skip.
 */
export async function responseRepairRows(
  tx: Db,
  window: { from: Date; to: Date; timeZone: string },
  machineIds: readonly string[],
  /** Planned work (PM, inspection) is never a breakdown; history rows with clock minutes count. */
  planned: readonly string[],
): Promise<Row[]> {
  return (
    await tx.query(
      `SELECT t.id, t.ref, t.machine_id, t.lead_person_id,
              to_char(t.reported_at AT TIME ZONE $3, 'YYYY-MM') AS month,
              to_char(t.reported_at AT TIME ZONE $3, 'YYYY-MM-DD') AS day,
              first_report.shift_code AS shift,
              t.response_min, t.active_min
         FROM ticket t
         -- Each ticket's first report, found in one pass: a subquery per ticket scanned every report each time
         -- (breakdown_report has no ticket index), about 1 s for Today on a Cosmos-sized plant (load test, 21 Dec).
         LEFT JOIN (SELECT DISTINCT ON (ticket_id) ticket_id, shift_code FROM breakdown_report
                     WHERE ticket_id IS NOT NULL ORDER BY ticket_id, created_at) first_report
                ON first_report.ticket_id = t.id
        WHERE t.reported_at >= $1 AND t.reported_at < $2
          AND t.kind = 'stopped' AND t.status <> 'cancelled'
          AND NOT (COALESCE(t.raised_channel, '') = ANY($5::text[]))
          AND t.machine_id = ANY($4::uuid[])
          AND (t.response_min IS NOT NULL OR t.active_min IS NOT NULL)
        ORDER BY t.reported_at`,
      [window.from, window.to, window.timeZone, machineIds, planned],
    )
  ).rows;
}
