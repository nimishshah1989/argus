import type { PoolClient } from 'pg';
import type { TravelStatus, TravelVehicle } from '@uptimo/shared';
import type { Signoff } from '@uptimo/domain/travel';

/** SQL on `travel_claim` and `travel_trip` (ADR 0420). Every query runs inside the caller's tenant transaction. */

type Db = Pick<PoolClient, 'query'>;

export interface ClaimRow {
  id: string;
  person_id: string;
  month: string;
  sent_at: Date | null;
  sent_by_login_id: string | null;
  signoffs: Signoff[];
  status: TravelStatus;
  remark: string | null;
}

export interface TripRow {
  id: string;
  claim_id: string;
  trip_date: string;
  from_place: string;
  to_place: string;
  times: number;
  km_each: string;
  km: string;
  vehicle: TravelVehicle;
  rate_paise: number;
  amount_paise: number;
  note: string | null;
  made_by_login_id: string | null;
}

const CLAIM = `id, person_id, to_char(month, 'YYYY-MM') AS month, sent_at, sent_by_login_id, signoffs,
  status, remark`;
const TRIP = `id, claim_id, to_char(trip_date, 'YYYY-MM-DD') AS trip_date, from_place, to_place, times,
  km_each, km, vehicle, rate_paise, amount_paise, note, made_by_login_id`;

export async function claimOf(tx: Db, personId: string, month: string): Promise<ClaimRow | null> {
  const rows = await tx.query(
    `SELECT ${CLAIM} FROM travel_claim WHERE person_id = $1 AND month = ($2 || '-01')::date`,
    [personId, month],
  );
  return (rows.rows[0] as ClaimRow | undefined) ?? null;
}

export async function claimById(tx: Db, id: string, lock = false): Promise<ClaimRow | null> {
  const rows = await tx.query(
    `SELECT ${CLAIM} FROM travel_claim WHERE id = $1${lock ? ' FOR UPDATE' : ''}`,
    [id],
  );
  return (rows.rows[0] as ClaimRow | undefined) ?? null;
}

/** The person's claim for a month, made on its first trip; locked, so two saves never race a send. */
export async function claimForTrip(
  tx: Db,
  tenantId: string,
  personId: string,
  month: string,
): Promise<ClaimRow> {
  await tx.query(
    `INSERT INTO travel_claim (tenant_id, person_id, month) VALUES ($1, $2, ($3 || '-01')::date)
     ON CONFLICT (tenant_id, person_id, month) DO NOTHING`,
    [tenantId, personId, month],
  );
  const rows = await tx.query(
    `SELECT ${CLAIM} FROM travel_claim WHERE person_id = $1 AND month = ($2 || '-01')::date FOR UPDATE`,
    [personId, month],
  );
  return rows.rows[0] as ClaimRow;
}

export async function tripsOf(tx: Db, claimId: string): Promise<TripRow[]> {
  return (
    await tx.query(
      `SELECT ${TRIP} FROM travel_trip WHERE claim_id = $1 ORDER BY trip_date, created_at`,
      [claimId],
    )
  ).rows as TripRow[];
}

/** A person's latest trips across months, newest first: the routes they use again. */
export async function recentTrips(tx: Db, personId: string, limit = 200): Promise<TripRow[]> {
  return (
    await tx.query(
      `SELECT t.id, t.claim_id, to_char(t.trip_date, 'YYYY-MM-DD') AS trip_date, t.from_place, t.to_place,
              t.times, t.km_each, t.km, t.vehicle, t.rate_paise, t.amount_paise, t.note
         FROM travel_trip t JOIN travel_claim c ON c.id = t.claim_id
        WHERE c.person_id = $1
        ORDER BY t.trip_date DESC, t.created_at DESC LIMIT $2`,
      [personId, limit],
    )
  ).rows as TripRow[];
}

export async function tripById(tx: Db, id: string): Promise<TripRow | null> {
  return (
    ((await tx.query(`SELECT ${TRIP} FROM travel_trip WHERE id = $1`, [id])).rows[0] as
      TripRow | undefined) ?? null
  );
}

export interface TripWrite {
  date: string;
  from: string;
  to: string;
  times: number;
  kmEach: number;
  vehicle: TravelVehicle;
  ratePaise: number;
  note: string | null;
}

export async function insertTrip(
  tx: Db,
  at: { tenantId: string; claimId: string; loginId: string },
  trip: TripWrite,
): Promise<TripRow> {
  const { tenantId, claimId, loginId } = at;
  const rows = await tx.query(
    `INSERT INTO travel_trip
       (tenant_id, claim_id, trip_date, from_place, to_place, times, km_each, vehicle, rate_paise, note, made_by_login_id)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)
     RETURNING ${TRIP}`,
    [
      tenantId,
      claimId,
      trip.date,
      trip.from,
      trip.to,
      trip.times,
      trip.kmEach,
      trip.vehicle,
      trip.ratePaise,
      trip.note,
      loginId,
    ],
  );
  return rows.rows[0] as TripRow;
}

export async function updateTrip(
  tx: Db,
  id: string,
  claimId: string,
  trip: TripWrite,
): Promise<TripRow> {
  const rows = await tx.query(
    `UPDATE travel_trip SET claim_id = $2, trip_date = $3, from_place = $4, to_place = $5, times = $6, km_each = $7,
            vehicle = $8, rate_paise = $9, note = $10, updated_at = now()
      WHERE id = $1 RETURNING ${TRIP}`,
    [
      id,
      claimId,
      trip.date,
      trip.from,
      trip.to,
      trip.times,
      trip.kmEach,
      trip.vehicle,
      trip.ratePaise,
      trip.note,
    ],
  );
  return rows.rows[0] as TripRow;
}

/** A trip change is a change to its month: My requests lists unsent months by their last change. */
export async function touchClaims(tx: Db, ids: readonly string[]): Promise<void> {
  await tx.query('UPDATE travel_claim SET updated_at = now() WHERE id = ANY($1::uuid[])', [
    [...new Set(ids)],
  ]);
}

export async function deleteTrip(tx: Db, id: string): Promise<void> {
  await tx.query('DELETE FROM travel_trip WHERE id = $1', [id]);
}

export async function saveClaimState(
  tx: Db,
  id: string,
  state: {
    status: TravelStatus;
    signoffs: Signoff[];
    sentAt?: 'now' | null;
    /** The login that sent it, with sentAt 'now'. */
    sentBy?: string;
    remark?: string | null;
  },
): Promise<void> {
  await tx.query(
    `UPDATE travel_claim
        SET status = $2, signoffs = $3::jsonb,
            sent_at = CASE WHEN $4::text = 'now' THEN now() WHEN $4::text = 'clear' THEN NULL ELSE sent_at END,
            sent_by_login_id = CASE WHEN $4::text = 'now' THEN $7::uuid ELSE sent_by_login_id END,
            remark = CASE WHEN $5::boolean THEN $6 ELSE remark END,
            updated_at = now()
      WHERE id = $1`,
    [
      id,
      state.status,
      JSON.stringify(state.signoffs),
      state.sentAt === 'now' ? 'now' : state.sentAt === null ? 'clear' : 'keep',
      state.remark !== undefined,
      state.remark ?? null,
      state.sentBy ?? null,
    ],
  );
}

export interface TeamRow extends ClaimRow {
  trips: number;
  times: number;
  km: string;
  amount_paise: string;
  updated_at: Date;
  /** The logins that logged its trips (a supervisor's "For:" trips make them a filer, ADR 0420). */
  makers: string[];
}

/** Claims with their sums, where `where` picks them (a trusted fragment; values go in `params`). */
async function claimsWithSums(tx: Db, where: string, params: unknown[]): Promise<TeamRow[]> {
  return (
    await tx.query(
      `SELECT c.id, c.person_id, to_char(c.month, 'YYYY-MM') AS month, c.sent_at, c.sent_by_login_id, c.signoffs,
              c.status, c.remark, c.updated_at,
              count(t.id)::int AS trips, COALESCE(sum(t.times), 0)::int AS times,
              COALESCE(sum(t.km), 0) AS km, COALESCE(sum(t.amount_paise), 0) AS amount_paise,
              COALESCE(array_agg(DISTINCT t.made_by_login_id) FILTER (WHERE t.made_by_login_id IS NOT NULL),
                       '{}') AS makers
         FROM travel_claim c LEFT JOIN travel_trip t ON t.claim_id = c.id
        WHERE ${where}
        GROUP BY c.id
       HAVING count(t.id) > 0 OR c.sent_at IS NOT NULL
        ORDER BY c.month DESC`,
      params,
    )
  ).rows as TeamRow[];
}

/** Every claim of a month with a trip or a send, with its sums. */
export const claimsOfMonth = (tx: Db, month: string): Promise<TeamRow[]> =>
  claimsWithSums(tx, `c.month = ($1 || '-01')::date`, [month]);

/** A person's claims of the last 12 months, newest month first (their "My requests" rows). */
export const claimsOfPerson = (tx: Db, personId: string): Promise<TeamRow[]> =>
  claimsWithSums(
    tx,
    `c.person_id = $1 AND c.month > (date_trunc('month', now()) - interval '12 months')`,
    [personId],
  );

/** Every claim waiting for a signature, any month (who may sign is the caller's to judge). */
export const claimsWaiting = (tx: Db): Promise<TeamRow[]> =>
  claimsWithSums(tx, `c.status = 'waiting'`, []);

/** Every trip of a month, for the team's Excel. */
export async function tripsOfMonth(
  tx: Db,
  month: string,
): Promise<(TripRow & { person_id: string })[]> {
  return (
    await tx.query(
      `SELECT c.person_id, t.id, t.claim_id, to_char(t.trip_date, 'YYYY-MM-DD') AS trip_date, t.from_place,
              t.to_place, t.times, t.km_each, t.km, t.vehicle, t.rate_paise, t.amount_paise, t.note
         FROM travel_trip t JOIN travel_claim c ON c.id = t.claim_id
        WHERE c.month = ($1 || '-01')::date
        ORDER BY c.person_id, t.trip_date, t.created_at`,
      [month],
    )
  ).rows as (TripRow & { person_id: string })[];
}
