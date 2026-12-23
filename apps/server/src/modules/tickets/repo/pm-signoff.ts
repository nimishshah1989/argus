import type { PoolClient } from 'pg';
import { PM_SIGN_SLOTS, type PmSignature, type PmSignoffs, type PmSignSlot } from '@uptimo/shared';

type Db = Pick<PoolClient, 'query'>;

/** A filed PM report as the sign-off reads it: its row and the signatures so far. */
export interface PmSignTarget {
  reportId: string;
  signoffs: PmSignoffs;
}

/** Why a PM report cannot be signed: no such job, not a PM job, or not filed yet. */
export type PmSignMiss = 'missing' | 'not-pm' | 'not-filed' | 'before-signoff';

/**
 * Locks the job's latest report row and reads its signatures (ADR 0276 rule 5). Only a closed PM job with a stored PM
 * report is signed: the work is filed before anyone signs it.
 */
export async function pmSignTarget(
  tx: Db,
  tenantId: string,
  ticketId: string,
): Promise<PmSignTarget | PmSignMiss> {
  const ticket = (
    await tx.query(
      'SELECT raised_channel, status FROM ticket WHERE tenant_id = $1 AND id = $2 FOR UPDATE',
      [tenantId, ticketId],
    )
  ).rows[0] as { raised_channel: string | null; status: string } | undefined;
  if (!ticket) return 'missing';
  if (ticket.raised_channel !== 'pm') return 'not-pm';
  if (ticket.status !== 'closed') return 'not-filed';
  const report = (
    await tx.query(
      `SELECT id, pm_report->'signoffs' AS signoffs FROM breakdown_report
       WHERE tenant_id = $1 AND ticket_id = $2 AND pm_report IS NOT NULL
       ORDER BY submitted_at DESC LIMIT 1 FOR UPDATE`,
      [tenantId, ticketId],
    )
  ).rows[0] as { id: string; signoffs: PmSignoffs | null } | undefined;
  if (!report) return 'not-filed';
  if (report.signoffs === null) return 'before-signoff';
  return { reportId: report.id, signoffs: report.signoffs ?? {} };
}

/** Writes one signature onto the stored report; the rest of the report is untouched. */
export async function savePmSignature(
  tx: Db,
  q: { tenantId: string; reportId: string; slot: PmSignSlot; signature: PmSignature },
): Promise<void> {
  await tx.query(
    `UPDATE breakdown_report
     SET pm_report = jsonb_set(pm_report, '{signoffs}',
       coalesce(pm_report->'signoffs', '{}'::jsonb) || jsonb_build_object($3::text, $4::jsonb))
     WHERE tenant_id = $1 AND id = $2`,
    [q.tenantId, q.reportId, q.slot, JSON.stringify(q.signature)],
  );
}

/**
 * Everyone who did a PM job, as its form's "Attended / Done by" names them: the lead, everyone who joined, and anyone
 * with time on it (a PM's start sets the lead and writes no crew row, ADR 0276 step b). Ids, oldest first.
 */
export async function pmJobPeople(tx: Db, tenantId: string, ticketId: string): Promise<string[]> {
  const rows = (
    await tx.query(
      `SELECT person_id, min(at) AS first_at FROM (
         SELECT lead_person_id AS person_id, reported_at AS at FROM ticket
          WHERE tenant_id = $1 AND id = $2 AND lead_person_id IS NOT NULL
         UNION ALL
         SELECT person_id, joined_at FROM crew_member WHERE tenant_id = $1 AND ticket_id = $2
         UNION ALL
         SELECT person_id, started_at FROM work_segment WHERE tenant_id = $1 AND ticket_id = $2
       ) p GROUP BY person_id ORDER BY first_at, person_id`,
      [tenantId, ticketId],
    )
  ).rows as { person_id: string }[];
  return rows.map((row) => row.person_id);
}

/**
 * Dates a filed PM report's signatures for a demo built in one go (the server stamps a signature with the moment it
 * is given): each place already signed takes the time given for it. Only the demo seed calls this.
 */
export async function redatePmSignoffs(
  tx: Pick<PoolClient, 'query'>,
  tenantId: string,
  ticketId: string,
  at: { maintenance: string; production: string; review: string },
): Promise<void> {
  await tx.query(
    `UPDATE breakdown_report
        SET pm_report = jsonb_set(pm_report, '{signoffs}', (
          SELECT coalesce(jsonb_object_agg(slot, entry || jsonb_build_object('at',
                   CASE slot WHEN 'maintenance' THEN $3 WHEN 'production' THEN $4 ELSE $5 END)), '{}'::jsonb)
            FROM jsonb_each(pm_report->'signoffs') AS signed(slot, entry)))
      WHERE tenant_id = $1 AND ticket_id = $2 AND pm_report ? 'signoffs'`,
    [tenantId, ticketId, at.maintenance, at.production, at.review],
  );
}

/**
 * Which of these filed PM jobs still miss a signature (ADR 0276 rule 5), by the latest report of each. A report filed
 * before the sign-off existed holds no `signoffs` and waits for nobody.
 */
export async function pmTicketsAwaitingSignature(
  tx: Db,
  tenantId: string,
  ticketIds: readonly string[],
): Promise<Set<string>> {
  if (ticketIds.length === 0) return new Set();
  const rows = (
    await tx.query(
      `SELECT ticket_id FROM (
         SELECT DISTINCT ON (ticket_id) ticket_id, pm_report->'signoffs' AS signoffs
           FROM breakdown_report
          WHERE tenant_id = $1 AND ticket_id = ANY($2::uuid[]) AND pm_report IS NOT NULL
          ORDER BY ticket_id, submitted_at DESC) latest
        WHERE signoffs IS NOT NULL AND NOT signoffs ?& $3::text[]`,
      [tenantId, ticketIds, [...PM_SIGN_SLOTS]],
    )
  ).rows as { ticket_id: string }[];
  return new Set(rows.map((row) => row.ticket_id));
}

/**
 * The signatures on the filed PM reports of these jobs, by job. A job with no report, or with one filed before
 * sign-off was in the app, is absent: nobody signs it (ADR 0276 rule 5).
 */
export async function pmSignoffsOf(
  tx: Db,
  tenantId: string,
  ticketIds: readonly string[],
): Promise<Map<string, PmSignoffs>> {
  if (ticketIds.length === 0) return new Map();
  const rows = (
    await tx.query(
      `SELECT DISTINCT ON (r.ticket_id) r.ticket_id, r.pm_report->'signoffs' AS signoffs
         FROM breakdown_report r JOIN ticket t ON t.tenant_id = r.tenant_id AND t.id = r.ticket_id
        WHERE r.tenant_id = $1 AND r.ticket_id = ANY($2::uuid[]) AND r.pm_report IS NOT NULL
          AND t.raised_channel = 'pm' AND t.status = 'closed'
        ORDER BY r.ticket_id, r.submitted_at DESC`,
      [tenantId, ticketIds],
    )
  ).rows as { ticket_id: string; signoffs: PmSignoffs | null }[];
  return new Map(rows.flatMap((row) => (row.signoffs ? [[row.ticket_id, row.signoffs]] : [])));
}
