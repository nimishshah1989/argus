import type { PoolClient } from 'pg';
import type { FeedbackKind } from '@uptimo/shared';
import { loginsByUsername, usernamesOf } from '../identity/index.js';

type Db = Pick<PoolClient, 'query'>;

export interface NewReport {
  tenantId: string;
  clientKey: string;
  kind: FeedbackKind;
  description: string;
  page: string | null;
  device: string | null;
  appVersion: string | null;
  role: string;
  loginId: string;
  personId: string | null;
  shots: readonly { bytes: Buffer; mime: string }[];
}

export interface ReportRow {
  id: string;
  kind: FeedbackKind;
  description: string;
  page: string | null;
  shots: number;
  createdAt: Date;
  status: 'queued' | 'sent';
  sentAt: Date | null;
  issueNumber: number | null;
}

const ROW = `id, kind, description, page, cardinality(shots) AS shots, created_at AS "createdAt", status,
  sent_at AS "sentAt", issue_number AS "issueNumber"`;

/** Writes a report, or returns the one this login already sent with the same key; null when another login used it. */
export async function insertReport(tx: Db, report: NewReport): Promise<ReportRow | null> {
  const inserted = (
    await tx.query(
      `INSERT INTO feedback_report (tenant_id, client_key, kind, description, page, device, app_version, role,
         reporter_login_id, reporter_person_id, shots, shot_types)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11::bytea[], $12::text[])
       ON CONFLICT (tenant_id, client_key) DO NOTHING
       RETURNING ${ROW}`,
      [
        report.tenantId,
        report.clientKey,
        report.kind,
        report.description,
        report.page,
        report.device,
        report.appVersion,
        report.role,
        report.loginId,
        report.personId,
        report.shots.map((s) => s.bytes),
        report.shots.map((s) => s.mime),
      ],
    )
  ).rows[0] as ReportRow | undefined;
  if (inserted) return inserted;
  return (
    ((
      await tx.query(
        `SELECT ${ROW} FROM feedback_report WHERE tenant_id = $1 AND client_key = $2 AND reporter_login_id = $3`,
        [report.tenantId, report.clientKey, report.loginId],
      )
    ).rows[0] as ReportRow | undefined) ?? null
  );
}

export async function reportsOfLogin(
  tx: Db,
  tenantId: string,
  loginId: string,
  limit: number,
): Promise<ReportRow[]> {
  return (
    await tx.query(
      `SELECT ${ROW} FROM feedback_report WHERE tenant_id = $1 AND reporter_login_id = $2
        ORDER BY created_at DESC LIMIT $3`,
      [tenantId, loginId, limit],
    )
  ).rows as ReportRow[];
}

export interface DueReport {
  id: string;
  kind: FeedbackKind;
  description: string;
  page: string | null;
  device: string | null;
  appVersion: string | null;
  role: string;
  personId: string | null;
  shots: Buffer[];
  shotTypes: string[];
  attempts: number;
  createdAt: Date;
}

/** The plant's reports whose turn has come, locked so a second worker skips them. */
export async function claimDue(
  tx: Db,
  tenantId: string,
  now: Date,
  limit: number,
): Promise<DueReport[]> {
  return (
    await tx.query(
      `SELECT id, kind, description, page, device, app_version AS "appVersion", role,
          reporter_person_id AS "personId", shots, shot_types AS "shotTypes", attempts, created_at AS "createdAt"
        FROM feedback_report
        WHERE tenant_id = $1 AND status = 'queued' AND next_attempt_at <= $2
        ORDER BY created_at LIMIT $3
        FOR UPDATE SKIP LOCKED`,
      [tenantId, now, limit],
    )
  ).rows as DueReport[];
}

/** Which report, of which plant, at what time. */
export interface ReportAt {
  tenantId: string;
  id: string;
  now: Date;
}

export async function markSent(
  tx: Db,
  { tenantId, id, now }: ReportAt,
  issue: { number: number; url: string },
): Promise<void> {
  await tx.query(
    `UPDATE feedback_report SET status = 'sent', issue_number = $3, issue_url = $4, sent_at = $5,
        attempts = attempts + 1, last_error = NULL, updated_at = $5
      WHERE tenant_id = $1 AND id = $2`,
    [tenantId, id, issue.number, issue.url, now],
  );
}

export async function markFailed(
  tx: Db,
  { tenantId, id, now }: ReportAt,
  failure: { error: string; next: Date },
): Promise<void> {
  await tx.query(
    `UPDATE feedback_report SET attempts = attempts + 1, last_error = left($3, 300), next_attempt_at = $4,
        updated_at = $5
      WHERE tenant_id = $1 AND id = $2`,
    [tenantId, id, failure.error, failure.next, now],
  );
}

/** Puts every waiting report of the plant off until `next` (no key, or the repository is not private). */
export async function deferAll(
  tx: Db,
  { tenantId, now }: Omit<ReportAt, 'id'>,
  hold: { reason: string; next: Date },
): Promise<number> {
  const result = await tx.query(
    `UPDATE feedback_report SET last_error = left($2, 300), next_attempt_at = $3, updated_at = $4
      WHERE tenant_id = $1 AND status = 'queued' AND next_attempt_at <= $4`,
    [tenantId, hold.reason, hold.next, now],
  );
  return result.rowCount ?? 0;
}

/** True when any plant in this database has a report whose turn has come; skips the fan-out otherwise. */
export async function anyDue(tx: Db, tenantId: string, now: Date): Promise<boolean> {
  return (
    ((
      await tx.query(
        `SELECT 1 FROM feedback_report WHERE tenant_id = $1 AND status = 'queued' AND next_attempt_at <= $2 LIMIT 1`,
        [tenantId, now],
      )
    ).rowCount ?? 0) > 0
  );
}

/** When the plant's oldest unsent report was made; null when nothing waits. */
export async function oldestWaiting(tx: Db, tenantId: string): Promise<Date | null> {
  const row = (
    await tx.query(
      `SELECT min(created_at) AS at FROM feedback_report WHERE tenant_id = $1 AND status = 'queued'`,
      [tenantId],
    )
  ).rows[0] as { at: Date | null } | undefined;
  return row?.at ?? null;
}

/** Unsent reports made before `before`, and the last thing GitHub or the gate said about them. */
export async function stuckReports(
  tx: Db,
  tenantId: string,
  before: Date,
): Promise<{ count: number; lastError: string | null }> {
  const row = (
    await tx.query(
      `SELECT count(*)::int AS count, max(last_error) AS "lastError" FROM feedback_report
        WHERE tenant_id = $1 AND status = 'queued' AND created_at < $2`,
      [tenantId, before],
    )
  ).rows[0] as { count: number; lastError: string | null };
  return row;
}

/** How many reports this login sent in the last hour. */
export async function sentInLastHour(tx: Db, tenantId: string, loginId: string): Promise<number> {
  const row = (
    await tx.query(
      `SELECT count(*)::int AS n FROM feedback_report
        WHERE tenant_id = $1 AND reporter_login_id = $2 AND created_at > now() - interval '1 hour'`,
      [tenantId, loginId],
    )
  ).rows[0] as { n: number };
  return row.n;
}

// --- The demo's nightly rebuild (ADR 0285 decision 7) ---

export interface CarriedReport {
  clientKey: string;
  kind: FeedbackKind;
  description: string;
  page: string | null;
  device: string | null;
  appVersion: string | null;
  role: string;
  /** The sign-in name of whoever sent it, matched to a login of the rebuilt company. */
  username: string | null;
  shots: Buffer[];
  shotTypes: string[];
  attempts: number;
  createdAt: Date;
}

/** A plant's unsent reports, with the sign-in name of whoever sent each, before the plant is deleted. */
export async function unsentReports(tx: Db, tenantId: string): Promise<CarriedReport[]> {
  const rows = (
    await tx.query(
      `SELECT client_key AS "clientKey", kind, description, page, device, app_version AS "appVersion", role,
          reporter_login_id AS "loginId", shots, shot_types AS "shotTypes", attempts, created_at AS "createdAt"
        FROM feedback_report WHERE tenant_id = $1 AND status = 'queued' ORDER BY created_at`,
      [tenantId],
    )
  ).rows as (Omit<CarriedReport, 'username'> & { loginId: string | null })[];
  const names = await usernamesOf(
    tx,
    tenantId,
    rows.flatMap((r) => (r.loginId ? [r.loginId] : [])),
  );
  return rows.map(({ loginId, ...r }) => ({
    ...r,
    username: (loginId && names.get(loginId)) || null,
  }));
}

/** Writes carried reports into the rebuilt plant, each under the login of the same sign-in name when there is one. */
export async function restoreReports(
  tx: Db,
  tenantId: string,
  reports: readonly CarriedReport[],
): Promise<number> {
  const logins = await loginsByUsername(
    tx,
    tenantId,
    reports.flatMap((r) => (r.username ? [r.username] : [])),
  );
  let n = 0;
  for (const r of reports) {
    const login = r.username ? logins.get(r.username) : undefined;
    const result = await tx.query(
      `INSERT INTO feedback_report (tenant_id, client_key, kind, description, page, device, app_version, role,
          reporter_login_id, reporter_person_id, shots, shot_types, attempts, created_at)
        VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11::bytea[], $12::text[], $13, $14)
        ON CONFLICT (tenant_id, client_key) DO NOTHING`,
      [
        tenantId,
        r.clientKey,
        r.kind,
        r.description,
        r.page,
        r.device,
        r.appVersion,
        r.role,
        login?.loginId ?? null,
        login?.personId ?? null,
        r.shots,
        r.shotTypes,
        r.attempts,
        r.createdAt,
      ],
    );
    n += result.rowCount ?? 0;
  }
  return n;
}
