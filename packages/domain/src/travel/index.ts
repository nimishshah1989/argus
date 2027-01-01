/**
 * Travel claims (ADR 0420): pure rules over a person's trips. The server reads the rows; this adds them up, finds the
 * places the person goes again and again, and says where the month's claim stands in the company's approval steps.
 */
import type { ApprovalStep, Signoff } from '@uptimo/shared/approval-steps';
import type { Role } from '../types.js';
import { DEFAULT_APPROVAL_STEPS } from '@uptimo/shared/approval-steps';
import {
  approvalStatus,
  maySign,
  stepsFor,
  waitingStep as waitingOn,
} from '../approvals/steps.js';

/** No steps set means the company's default one-step sign-off (ADR 0430). */
const orDefault = (steps: readonly ApprovalStep[]): readonly ApprovalStep[] =>
  steps.length ? steps : DEFAULT_APPROVAL_STEPS;

export type Vehicle = 'two_wheeler' | 'four_wheeler';

export interface TripFigures {
  date: string;
  from: string;
  to: string;
  times: number;
  kmEach: number;
  km: number;
  vehicle: Vehicle;
  amountPaise: number;
}

export interface Totals {
  trips: number;
  times: number;
  km: number;
  amountPaise: number;
}

/** Km with one decimal, free of float dust (0.1 + 0.2). */
export const roundKm = (km: number): number => Math.round(km * 10) / 10;

/** The paise a trip is worth: times × km each × rate, to the nearest paisa (as the database column). */
export function tripAmountPaise(times: number, kmEach: number, ratePaise: number): number {
  return Math.round(roundKm(times * kmEach) * ratePaise);
}

export function totalsOf(
  trips: readonly Pick<TripFigures, 'times' | 'km' | 'amountPaise'>[],
): Totals {
  return {
    trips: trips.length,
    times: trips.reduce((sum, t) => sum + t.times, 0),
    km: roundKm(trips.reduce((sum, t) => sum + t.km, 0)),
    amountPaise: trips.reduce((sum, t) => sum + t.amountPaise, 0),
  };
}

export interface Route {
  from: string;
  to: string;
  kmEach: number;
  vehicle: Vehicle;
  uses: number;
}

const placeKey = (place: string): string => place.trim().toLowerCase().replace(/\s+/g, ' ');

/**
 * The routes a person used before, most used first (newest first on a tie), each with the km and vehicle of its
 * latest trip. `trips` come newest first. The paper form shows the same few routes all month; this saves the typing.
 */
export function routesOf(trips: readonly TripFigures[], limit = 6): Route[] {
  const byKey = new Map<string, Route & { order: number }>();
  trips.forEach((trip, order) => {
    const key = `${placeKey(trip.from)}→${placeKey(trip.to)}`;
    const seen = byKey.get(key);
    if (seen) seen.uses += 1;
    else
      byKey.set(key, {
        from: trip.from.trim(),
        to: trip.to.trim(),
        kmEach: trip.kmEach,
        vehicle: trip.vehicle,
        uses: 1,
        order,
      });
  });
  return [...byKey.values()]
    .sort((a, b) => b.uses - a.uses || a.order - b.order)
    .slice(0, limit)
    .map(({ order: _order, ...route }) => route);
}

/** `2026-12` for `2026-12-05`. */
export const monthOfDay = (day: string): string => day.slice(0, 7);

/** The first day of a month, as the claim row keeps it. */
export const firstDay = (month: string): string => `${month}-01`;

export type ClaimStatus = 'draft' | 'waiting' | 'approved' | 'refused';

export interface ClaimState {
  status: ClaimStatus;
  signoffs: readonly Signoff[];
  amountPaise: number;
}

/** Whole rupees of a claim, the size the approval steps' `over` compares with. */
export const claimSize = (amountPaise: number): number => amountPaise / 100;

/** The steps this claim goes through, each with its signature once signed. */
export function claimSteps(
  steps: readonly ApprovalStep[],
  claim: ClaimState,
): { step: ApprovalStep; signoff: Signoff | null }[] {
  return stepsFor(orDefault(steps), claimSize(claim.amountPaise)).map((step) => ({
    step,
    signoff: claim.signoffs.find((s) => s.step === step.key) ?? null,
  }));
}

/** The state after a signature: still waiting, approved, or refused (which sends it back to the person). */
export function statusAfter(steps: readonly ApprovalStep[], claim: ClaimState): ClaimStatus {
  return approvalStatus(orDefault(steps), claim.signoffs, claimSize(claim.amountPaise));
}

/**
 * The step the claim waits on, when it waits. If Settings took that step out while the claim waited, the claim waits
 * on the last step left, which a head, the plant head or an admin may always sign (same rule as leave).
 */
export function waitingStep(
  steps: readonly ApprovalStep[],
  claim: ClaimState,
): ApprovalStep | null {
  if (claim.status !== 'waiting') return null;
  return waitingOn(orDefault(steps), claim.signoffs, claimSize(claim.amountPaise));
}

/** The step this reader may sign now, or null. Never the claim's own person, never a shared login. */
export function signableStep(
  steps: readonly ApprovalStep[],
  claim: ClaimState,
  reader: { login: string; role: string; isOwner: boolean; shared: boolean },
): ApprovalStep | null {
  const step = waitingStep(steps, claim);
  if (!step) return null;
  const may = maySign({
    steps: orDefault(steps),
    signoffs: claim.signoffs,
    size: claimSize(claim.amountPaise),
    role: reader.role as Role,
    isOwner: reader.isOwner,
    shared: reader.shared,
    loginId: reader.login,
    waiting: true,
  });
  return may ? step : null;
}

/** The person may add, change or remove trips while the month is not sent, or after a refusal. */
export const editable = (status: ClaimStatus): boolean =>
  status === 'draft' || status === 'refused';

export type { ApprovalStep, Signoff };
export { DEFAULT_APPROVAL_STEPS };
