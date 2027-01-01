import type { PoolClient } from 'pg';
import type { Signoff } from '@uptimo/shared/approval-steps';
import type { LeaveStatus } from '@uptimo/shared/leave';

type Db = Pick<PoolClient, 'query'>;

/** A `leave_request` row as the module works with it (ADR 0431). */
export interface LeaveRecord {
  id: string;
  personId: string;
  typeCode: string;
  from: string;
  to: string;
  halfDay: boolean;
  days: number;
  reason: string | null;
  status: LeaveStatus;
  signoffs: Signoff[];
  filedByLoginId: string | null;
  filedForOther: boolean;
  createdAt: string;
}

const COLUMNS = `id, person_id, type_code, to_char(from_day, 'YYYY-MM-DD') AS from_day,
  to_char(to_day, 'YYYY-MM-DD') AS to_day, half_day, days::float8 AS days, reason, status, signoffs,
  filed_by_login_id, filed_for_other, created_at`;

interface Raw {
  id: string;
  person_id: string;
  type_code: string;
  from_day: string;
  to_day: string;
  half_day: boolean;
  days: number;
  reason: string | null;
  status: LeaveStatus;
  signoffs: Signoff[];
  filed_by_login_id: string | null;
  filed_for_other: boolean;
  created_at: Date;
}

const record = (r: Raw): LeaveRecord => ({
  id: r.id,
  personId: r.person_id,
  typeCode: r.type_code,
  from: r.from_day,
  to: r.to_day,
  halfDay: r.half_day,
  days: Number(r.days),
  reason: r.reason,
  status: r.status,
  signoffs: r.signoffs,
  filedByLoginId: r.filed_by_login_id,
  filedForOther: r.filed_for_other,
  createdAt: r.created_at.toISOString(),
});

/** A person's requests whose days touch a period, newest first. */
export async function leaveOfPerson(
  tx: Db,
  tenantId: string,
  personId: string,
  since: string,
): Promise<LeaveRecord[]> {
  const rows: Raw[] = (
    await tx.query(
      `SELECT ${COLUMNS} FROM leave_request
        WHERE tenant_id = $1 AND person_id = $2 AND to_day >= $3::date
        ORDER BY from_day DESC, created_at DESC LIMIT 200`,
      [tenantId, personId, since],
    )
  ).rows;
  return rows.map(record);
}

/** Every request still waiting, oldest first: the approver's queue is filtered from these. */
export async function waitingLeave(tx: Db, tenantId: string): Promise<LeaveRecord[]> {
  const rows: Raw[] = (
    await tx.query(
      `SELECT ${COLUMNS} FROM leave_request
        WHERE tenant_id = $1 AND status = 'waiting' ORDER BY created_at LIMIT 500`,
      [tenantId],
    )
  ).rows;
  return rows.map(record);
}

/** Requests filed by a login for other people, still live or recent: a supervisor sees what they asked for. */
export async function leaveFiledBy(
  tx: Db,
  tenantId: string,
  loginId: string,
  since: string,
): Promise<LeaveRecord[]> {
  const rows: Raw[] = (
    await tx.query(
      `SELECT ${COLUMNS} FROM leave_request
        WHERE tenant_id = $1 AND filed_by_login_id = $2 AND to_day >= $3::date
        ORDER BY from_day DESC LIMIT 200`,
      [tenantId, loginId, since],
    )
  ).rows;
  return rows.map(record);
}

export async function leaveById(
  tx: Db,
  tenantId: string,
  id: string,
  lock = false,
): Promise<LeaveRecord | undefined> {
  const rows: Raw[] = (
    await tx.query(
      `SELECT ${COLUMNS} FROM leave_request WHERE tenant_id = $1 AND id = $2 ${lock ? 'FOR UPDATE' : ''}`,
      [tenantId, id],
    )
  ).rows;
  return rows[0] ? record(rows[0]) : undefined;
}

/** Holds one person's leave until the transaction ends, so two filings at once cannot both pass the overlap check. */
export async function lockPersonLeave(tx: Db, tenantId: string, personId: string): Promise<void> {
  await tx.query('SELECT pg_advisory_xact_lock(hashtextextended($1, 0))', [
    `leave:${tenantId}:${personId}`,
  ]);
}

/** Live (waiting or approved) requests whose days touch a period, of some people or of all. */
export async function liveLeaveBetween(
  tx: Db,
  tenantId: string,
  q: { from: string; to: string; personIds?: readonly string[]; approvedOnly?: boolean },
): Promise<LeaveRecord[]> {
  const rows: Raw[] = (
    await tx.query(
      `SELECT ${COLUMNS} FROM leave_request
        WHERE tenant_id = $1 AND from_day <= $3::date AND to_day >= $2::date
          AND status = ANY($4::text[])
          AND ($5::uuid[] IS NULL OR person_id = ANY($5::uuid[]))
        ORDER BY from_day, person_id LIMIT 2000`,
      [
        tenantId,
        q.from,
        q.to,
        q.approvedOnly ? ['approved'] : ['waiting', 'approved'],
        q.personIds ? [...q.personIds] : null,
      ],
    )
  ).rows;
  return rows.map(record);
}

export interface NewLeaveRow {
  personId: string;
  typeCode: string;
  from: string;
  to: string;
  halfDay: boolean;
  days: number;
  reason: string | null;
  status: LeaveStatus;
  signoffs: Signoff[];
  filedByLoginId: string;
  filedForOther: boolean;
}

export async function insertLeave(tx: Db, tenantId: string, n: NewLeaveRow): Promise<string> {
  return (
    await tx.query(
      `INSERT INTO leave_request
         (tenant_id, person_id, type_code, from_day, to_day, half_day, days, reason, status, signoffs, filed_by_login_id,
          filed_for_other)
       VALUES ($1, $2, $3, $4::date, $5::date, $6, $7, $8, $9, $10::jsonb, $11, $12) RETURNING id`,
      [
        tenantId,
        n.personId,
        n.typeCode,
        n.from,
        n.to,
        n.halfDay,
        n.days,
        n.reason,
        n.status,
        JSON.stringify(n.signoffs),
        n.filedByLoginId,
        n.filedForOther,
      ],
    )
  ).rows[0].id as string;
}

export async function saveSignoffs(
  tx: Db,
  tenantId: string,
  id: string,
  change: { status: LeaveStatus; signoffs: Signoff[] },
): Promise<void> {
  await tx.query(
    `UPDATE leave_request SET status = $3, signoffs = $4::jsonb, updated_at = now()
      WHERE tenant_id = $1 AND id = $2`,
    [tenantId, id, change.status, JSON.stringify(change.signoffs)],
  );
}

export async function cancelLeave(
  tx: Db,
  tenantId: string,
  id: string,
  loginId: string,
): Promise<void> {
  await tx.query(
    `UPDATE leave_request
        SET status = 'cancelled', cancelled_by_login_id = $3, cancelled_at = now(), updated_at = now()
      WHERE tenant_id = $1 AND id = $2`,
    [tenantId, id, loginId],
  );
}
