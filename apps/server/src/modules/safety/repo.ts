import type { PoolClient } from 'pg';
import type { EmergencyKind, EmergencyOutcome } from '@uptimo/shared';

type Db = Pick<PoolClient, 'query'>;

/** One line of an emergency's timeline: ids and times only, never a name (ADR 0185). */
export interface TimelineEntry {
  at: string;
  type: 'raised' | 'alerted' | 'kind' | 'responded' | 'pressed_again' | 'closed' | 'rounds_ended';
  personId?: string | null;
  round?: number;
  kind?: EmergencyKind;
  told?: string[];
  withPush?: number;
}

export interface EmergencyRow {
  id: string;
  kind: EmergencyKind;
  status: 'open' | 'closed';
  raised_at: Date;
  raised_by_login_id: string | null;
  raised_by_person_id: string | null;
  machine_id: string | null;
  cell: string | null;
  client_key: string;
  round: number;
  alerted: string[];
  timeline: TimelineEntry[];
  first_response_at: Date | null;
  first_responder_id: string | null;
  closed_at: Date | null;
  closed_by_person_id: string | null;
  outcome: EmergencyOutcome | null;
  injured: boolean | null;
  close_note: string | null;
}

const COLUMNS = `e.id, e.kind, e.status, e.raised_at, e.raised_by_login_id, e.raised_by_person_id, e.machine_id,
  e.cell, e.client_key, e.round, e.alerted, e.timeline, e.first_response_at,
  e.first_responder_id, e.closed_at, e.closed_by_person_id, e.outcome, e.injured, e.close_note`;
const FROM = 'FROM emergency e';

export async function emergencyById(
  tx: Db,
  tenantId: string,
  id: string,
  lock = false,
): Promise<EmergencyRow | undefined> {
  return (
    await tx.query(
      `SELECT ${COLUMNS} ${FROM} WHERE e.tenant_id = $1 AND e.id = $2${lock ? ' FOR UPDATE OF e' : ''}`,
      [tenantId, id],
    )
  ).rows[0];
}

export async function emergencyByClientKey(
  tx: Db,
  tenantId: string,
  clientKey: string,
): Promise<EmergencyRow | undefined> {
  return (
    await tx.query(`SELECT ${COLUMNS} ${FROM} WHERE e.tenant_id = $1 AND e.client_key = $2`, [
      tenantId,
      clientKey,
    ])
  ).rows[0];
}

/** An open emergency raised at the same machine, or the same cell, since `since`: a second press joins it. */
export async function openEmergencyNear(
  tx: Db,
  tenantId: string,
  where: { machineId: string | null; cell: string | null },
  since: Date,
): Promise<EmergencyRow | undefined> {
  if (!where.machineId && !where.cell) return undefined;
  return (
    await tx.query(
      `SELECT ${COLUMNS} ${FROM}
        WHERE e.tenant_id = $1 AND e.status = 'open' AND e.raised_at >= $2
          AND (($3::uuid IS NOT NULL AND e.machine_id = $3::uuid)
            OR ($4::text IS NOT NULL AND lower(e.cell) = lower($4::text)))
        ORDER BY e.raised_at DESC LIMIT 1 FOR UPDATE OF e`,
      [tenantId, since, where.machineId, where.cell],
    )
  ).rows[0];
}

export async function openEmergencies(tx: Db, tenantId: string): Promise<EmergencyRow[]> {
  return (
    await tx.query(
      `SELECT ${COLUMNS} ${FROM} WHERE e.tenant_id = $1 AND e.status = 'open' ORDER BY e.raised_at DESC LIMIT 20`,
      [tenantId],
    )
  ).rows;
}

/** The log, newest first, at most `limit` rows raised at or after `from`. */
export async function emergenciesSince(
  tx: Db,
  tenantId: string,
  from: Date,
  limit: number,
): Promise<EmergencyRow[]> {
  return (
    await tx.query(
      `SELECT ${COLUMNS} ${FROM} WHERE e.tenant_id = $1 AND e.raised_at >= $2
        ORDER BY e.raised_at DESC LIMIT $3`,
      [tenantId, from, limit],
    )
  ).rows;
}

export interface NewEmergency {
  tenantId: string;
  clientKey: string;
  kind: EmergencyKind;
  raisedAt: Date;
  loginId: string;
  personId: string | null;
  machineId: string | null;
  cell: string | null;
  timeline: TimelineEntry[];
}

/** Inserts the press; a second insert with the same phone key writes nothing and returns undefined. */
export async function insertEmergency(tx: Db, e: NewEmergency): Promise<string | undefined> {
  return (
    await tx.query(
      `INSERT INTO emergency (tenant_id, client_key, kind, raised_at, raised_by_login_id, raised_by_person_id,
         machine_id, cell, timeline)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9::jsonb)
       ON CONFLICT (tenant_id, client_key) DO NOTHING RETURNING id`,
      [
        e.tenantId,
        e.clientKey,
        e.kind,
        e.raisedAt,
        e.loginId,
        e.personId,
        e.machineId,
        e.cell,
        JSON.stringify(e.timeline),
      ],
    )
  ).rows[0]?.id;
}

/** Adds lines to the timeline of one emergency. */
export async function appendTimeline(
  tx: Db,
  tenantId: string,
  id: string,
  entries: readonly TimelineEntry[],
): Promise<void> {
  await tx.query(
    `UPDATE emergency SET timeline = timeline || $3::jsonb, updated_at = now()
      WHERE tenant_id = $1 AND id = $2`,
    [tenantId, id, JSON.stringify(entries)],
  );
}

export async function setKind(
  tx: Db,
  tenantId: string,
  id: string,
  kind: EmergencyKind,
): Promise<void> {
  await tx.query(
    'UPDATE emergency SET kind = $3, updated_at = now() WHERE tenant_id = $1 AND id = $2',
    [tenantId, id, kind],
  );
}

/** One round went out: its number and everyone told so far. */
export async function recordRound(
  tx: Db,
  tenantId: string,
  id: string,
  r: { round: number; alerted: readonly string[] },
): Promise<void> {
  await tx.query(
    `UPDATE emergency SET round = $3, alerted = $4::uuid[], updated_at = now()
      WHERE tenant_id = $1 AND id = $2`,
    [tenantId, id, r.round, r.alerted],
  );
}

/** The first "I'm going" is kept on the row; every answer is in the timeline. */
export async function recordFirstResponse(
  tx: Db,
  tenantId: string,
  id: string,
  first: { personId: string; at: Date },
): Promise<void> {
  await tx.query(
    `UPDATE emergency SET first_response_at = $4, first_responder_id = $3, updated_at = now()
      WHERE tenant_id = $1 AND id = $2 AND first_response_at IS NULL`,
    [tenantId, id, first.personId, first.at],
  );
}

export interface Closing {
  at: Date;
  personId: string | null;
  loginId: string;
  outcome: EmergencyOutcome;
  injured: boolean | null;
  note: string | null;
}

export async function closeEmergency(
  tx: Db,
  tenantId: string,
  id: string,
  c: Closing,
): Promise<void> {
  await tx.query(
    `UPDATE emergency SET status = 'closed', closed_at = $3, closed_by_person_id = $4, closed_by_login_id = $5,
       outcome = $6, injured = $7, close_note = $8, updated_at = now()
      WHERE tenant_id = $1 AND id = $2 AND status = 'open'`,
    [tenantId, id, c.at, c.personId, c.loginId, c.outcome, c.injured, c.note],
  );
}
