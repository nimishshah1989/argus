import type { PoolClient } from 'pg';
import type { TravelTripBody } from '@uptimo/shared';
import { editable, monthOfDay } from '@uptimo/domain/travel';
import { refuse, type AuthContext, type Refusal } from '../../kernel/index.js';
import { plantToday } from '../plant/index.js';
import {
  claimById,
  claimForTrip,
  deleteTrip,
  insertTrip,
  touchClaims,
  tripById,
  updateTrip,
  type TripRow,
} from './repo.js';
import { rateFor, ratesOf, tripOut } from './service.js';
import { FUTURE, isTeam, LOCKED, NO_RATE, NOT_YOURS, whoFor } from './who.js';

const OTHER_PERSON = refuse(
  422,
  'validation',
  'A trip stays with the person it was logged for. Remove it and log it again for someone else.',
  'personId',
);

/**
 * The trip and whose month it is in, when the caller may change it and its month may change; the refusal otherwise.
 * A trip is the caller's when it is in their own month, or when they logged it for someone.
 */
async function ownTrip(
  tx: PoolClient,
  tripId: string,
  ctx: AuthContext,
): Promise<{ trip: TripRow; personId: string } | Refusal> {
  const trip = await tripById(tx, tripId);
  const claim = trip ? await claimById(tx, trip.claim_id, true) : null;
  const theirs =
    claim?.person_id === ctx.personId || (isTeam(ctx) && trip?.made_by_login_id === ctx.loginId);
  if (!trip || !claim || !theirs) return NOT_YOURS;
  return editable(claim.status) ? { trip, personId: claim.person_id } : LOCKED;
}

/**
 * The rate a saved trip keeps: a new trip takes today's rate for its vehicle; a changed trip keeps the rate it was
 * logged at (ADR 0420, a trip keeps the rate of its day) unless its vehicle changes.
 */
async function rateOf(
  tx: PoolClient,
  tenantId: string,
  body: TravelTripBody,
  before: TripRow | null,
): Promise<number | null> {
  if (before && before.vehicle === body.vehicle) return before.rate_paise;
  return rateFor(await ratesOf(tx, tenantId), body.vehicle);
}

/** Whose month the saved trip goes in, and the trip as it was before a change; the refusal otherwise. */
async function target(
  tx: PoolClient,
  ctx: AuthContext,
  body: TravelTripBody,
  id: string | null,
): Promise<{ personId: string; before: TripRow | null } | Refusal> {
  if (!id) {
    const who = await whoFor(tx, ctx, body.personId);
    return 'personId' in who ? { personId: who.personId, before: null } : who;
  }
  const own = await ownTrip(tx, id, ctx);
  if (!('trip' in own)) return own;
  if (body.personId && body.personId !== own.personId) return OTHER_PERSON;
  return { personId: own.personId, before: own.trip };
}

/** Saves a trip (new, or a change to one the caller may change), into the claim of the trip's month. */
export async function saveTrip(
  tx: PoolClient,
  ctx: AuthContext,
  body: TravelTripBody,
  id: string | null,
): Promise<Refusal> {
  const to = await target(tx, ctx, body, id);
  if (!('personId' in to)) return to;
  const { personId, before } = to;
  if (body.date > (await plantToday(tx, ctx.tenantId))) return FUTURE;
  const rate = await rateOf(tx, ctx.tenantId, body, before);
  if (rate === null) return NO_RATE;
  const claim = await claimForTrip(tx, ctx.tenantId, personId, monthOfDay(body.date));
  if (!editable(claim.status)) return LOCKED;
  const { personId: _for, ...fields } = body;
  const write = { ...fields, ratePaise: rate, note: body.note || null };
  const row = before
    ? await updateTrip(tx, before.id, claim.id, write)
    : await insertTrip(
        tx,
        { tenantId: ctx.tenantId, claimId: claim.id, loginId: ctx.loginId },
        write,
      );
  await touchClaims(tx, [claim.id, ...(before ? [before.claim_id] : [])]);
  return { status: before ? 200 : 201, body: tripOut(row) };
}

export async function removeTrip(tx: PoolClient, ctx: AuthContext, id: string): Promise<Refusal> {
  const own = await ownTrip(tx, id, ctx);
  if (!('trip' in own)) return own;
  await deleteTrip(tx, id);
  await touchClaims(tx, [own.trip.claim_id]);
  return { status: 200, body: { ok: true } };
}
