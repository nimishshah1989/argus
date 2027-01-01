import type { PoolClient } from 'pg';
import {
  travelRatesSchema,
  type TravelClaim,
  type TravelRates,
  type TravelSignoff,
  type TravelTrip,
  type TravelVehicle,
} from '@uptimo/shared';
import {
  claimSteps,
  editable,
  signableStep,
  waitingStep,
  totalsOf,
  type ApprovalStep,
  type Signoff,
} from '@uptimo/domain/travel';
import { DEFAULT_APPROVAL_STEPS } from '@uptimo/shared/approval-steps';
import { canSeeTeamTravel, type Role } from '@uptimo/domain';
import type { AuthContext } from '../../kernel/index.js';
import { loginNames, peopleByIds } from '../identity/index.js';
import { approvalStepsOf, setting } from '../plant/index.js';
import type { ClaimRow, TripRow } from './repo.js';

type Db = Pick<PoolClient, 'query'>;

export const RATES_KEY = 'travel_rates';

/** Rs 3.75 (the plant's paper form) and Rs 7 per km (Nimish, 1 Jan 2027) until the company sets its own. */
export const DEFAULT_RATES: TravelRates = { twoWheeler: 375, fourWheeler: 700 };

/** The company's rates per km (ADR 0420 point 2); a rate set to null switches that vehicle off. */
export async function ratesOf(tx: Db, tenantId: string): Promise<TravelRates> {
  const parsed = travelRatesSchema.safeParse(await setting(tx, tenantId, RATES_KEY));
  return parsed.success ? parsed.data : DEFAULT_RATES;
}

export function rateFor(rates: TravelRates, vehicle: TravelVehicle): number | null {
  return vehicle === 'two_wheeler' ? rates.twoWheeler : rates.fourWheeler;
}

/** The company's steps for travel claims (the shared approval setting, ADR 0430), or the default one-step sign-off. */
export async function travelSteps(tx: Db, tenantId: string): Promise<ApprovalStep[]> {
  return (await approvalStepsOf(tx, tenantId, 'travel')).steps;
}

export const kmOf = (value: string | number): number => Math.round(Number(value) * 10) / 10;

export function tripOut(row: TripRow): TravelTrip {
  return {
    id: row.id,
    date: row.trip_date,
    from: row.from_place,
    to: row.to_place,
    times: row.times,
    kmEach: kmOf(row.km_each),
    km: kmOf(row.km),
    vehicle: row.vehicle,
    ratePaise: row.rate_paise,
    amountPaise: Number(row.amount_paise),
    note: row.note,
  };
}

/**
 * The reader as the approval rule needs them. The claim counts as theirs when it is their own month, or when they
 * filed it for someone (sent it, or logged a trip in it): a supervisor who logs for a person never also signs it.
 */
export const readerOf = (
  ctx: AuthContext,
  personId: string,
  filers: readonly (string | null)[] = [],
) => ({
  login: ctx.loginId,
  role: ctx.role,
  isOwner: ctx.personId === personId || filers.includes(ctx.loginId),
  shared: ctx.shared,
});

/** The logins that filed a claim: its sender and whoever logged its trips. */
export const filersOf = (claim: ClaimRow | null, trips: readonly TripRow[]): (string | null)[] => [
  claim?.sent_by_login_id ?? null,
  ...trips.map((t) => t.made_by_login_id),
];

export async function signoffViews(
  tx: Db,
  signoffs: readonly Signoff[],
  labels: ReadonlyMap<string, string>,
): Promise<TravelSignoff[]> {
  const names = await loginNames(tx, [...new Set(signoffs.map((s) => s.by_login))]);
  return signoffs.map((s) => ({
    step: labels.get(s.step) ?? s.step,
    decision: s.decision,
    byName: names.get(s.by_login) ?? '—',
    at: s.at,
    note: s.note,
  }));
}

export interface ClaimInput {
  claim: ClaimRow | null;
  person: { id: string; name: string };
  month: string;
  trips: TripRow[];
  steps: ApprovalStep[];
}

/** Step labels by key; the default head step first, so a claim signed on the fallback step shows "Approved by". */
export const stepLabels = (steps: readonly ApprovalStep[]): Map<string, string> =>
  new Map([...DEFAULT_APPROVAL_STEPS, ...steps].map((s) => [s.key, s.label]));

/** Each step of the claim with its signature once signed, in the reply's words. */
async function stepViews(tx: Db, steps: ApprovalStep[], state: ClaimState) {
  const labels = stepLabels(steps);
  const views = await signoffViews(tx, state.signoffs, labels);
  const viewAt = (at: number): TravelSignoff | null => (at < 0 ? null : (views[at] ?? null));
  return {
    steps: claimSteps(steps, state).map(({ step }) => ({
      key: step.key,
      label: step.label,
      roles: [...step.roles],
      signoff: viewAt(
        state.signoffs.findIndex((s) => s.step === step.key && s.decision === 'approved'),
      ),
    })),
    refusal: viewAt(state.signoffs.findIndex((s) => s.decision === 'refused')),
  };
}

type ClaimState = { status: TravelClaim['status']; signoffs: Signoff[]; amountPaise: number };

/** The stored side of a claim, or a month with no trip yet. */
function storedOf(claim: ClaimRow | null, amountPaise: number) {
  if (!claim)
    return {
      id: null,
      sentAt: null,
      remark: null,
      state: { status: 'draft' as const, signoffs: [], amountPaise },
    };
  return {
    id: claim.id,
    sentAt: claim.sent_at ? claim.sent_at.toISOString() : null,
    remark: claim.remark,
    state: { status: claim.status, signoffs: claim.signoffs, amountPaise },
  };
}

/** One person's month as the reader sees it (ADR 0420): trips, totals, steps, and what the reader may do. */
export async function claimView(tx: Db, ctx: AuthContext, input: ClaimInput): Promise<TravelClaim> {
  const trips = input.trips.map(tripOut);
  const totals = totalsOf(trips);
  const { id, sentAt, remark, state } = storedOf(input.claim, totals.amountPaise);
  const reader = readerOf(ctx, input.person.id, filersOf(input.claim, input.trips));
  const team = canSeeTeamTravel({ role: ctx.role as Role, grants: ctx.grants });
  const sign = id && team ? signableStep(input.steps, state, reader) : null;
  const waiting = waitingStep(input.steps, state);
  const own = reader.isOwner && editable(state.status);
  const forOther = ctx.personId !== input.person.id;
  // for someone else: only the trips this login logged, and adding more when the reader holds the team right
  const filing = forOther && team && editable(state.status);
  const logged = input.trips.filter((t) => t.made_by_login_id === ctx.loginId).map((t) => t.id);
  return {
    id,
    person: input.person,
    month: input.month,
    status: state.status,
    sentAt,
    remark,
    trips,
    totals,
    ...(await stepViews(tx, input.steps, state)),
    mine: !forOther,
    canEdit: own || filing,
    changeable: own ? trips.map((t) => t.id) : filing ? logged : [],
    canSend: own && trips.length > 0,
    signStep: sign ? sign.key : null,
    waitingRoles: waiting ? [...waiting.roles] : null,
  };
}

export async function personName(tx: Db, tenantId: string, personId: string): Promise<string> {
  return (await peopleByIds(tx, tenantId, [personId]))[0]?.name ?? '—';
}
