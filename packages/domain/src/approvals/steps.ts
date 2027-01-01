import type { ApprovalStep, Signoff } from '@uptimo/shared/approval-steps';
import type { Role } from '../types.js';

/**
 * The sign-off rule every request shares (ADR 0430): leave requests and travel claims both run it, so one request
 * reads the same whichever kind it is. Pure: the caller loads the company's steps and the request's trail.
 *
 * - A step with `over` applies only when the request's size is above it (leave days, travel rupees).
 * - Steps are signed in order. A refusal at any step ends the request.
 * - Nobody signs their own request, a shared login signs nothing, and one person signs at most one step of a request,
 *   so two steps always mean two people.
 */

export type ApprovalStatus = 'waiting' | 'approved' | 'refused';

/** The steps this request must pass, in order. */
export function stepsFor(steps: readonly ApprovalStep[], size: number): ApprovalStep[] {
  return steps.filter((s) => s.over === undefined || size > s.over);
}

/** The first step still unsigned; null once every step is approved or the request was refused. */
export function nextStep(
  steps: readonly ApprovalStep[],
  signoffs: readonly Signoff[],
  size: number,
): ApprovalStep | null {
  if (signoffs.some((s) => s.decision === 'refused')) return null;
  const approved = new Set(signoffs.filter((s) => s.decision === 'approved').map((s) => s.step));
  return stepsFor(steps, size).find((s) => !approved.has(s.key)) ?? null;
}

export function approvalStatus(
  steps: readonly ApprovalStep[],
  signoffs: readonly Signoff[],
  size: number,
): ApprovalStatus {
  if (signoffs.some((s) => s.decision === 'refused')) return 'refused';
  return nextStep(steps, signoffs, size) === null ? 'approved' : 'waiting';
}

export interface SignerCheck {
  steps: readonly ApprovalStep[];
  signoffs: readonly Signoff[];
  size: number;
  role: Role;
  loginId: string;
  /** The request is the signer's own (filed by them or for them). */
  isOwner: boolean;
  shared: boolean;
}

export type SignRefusal =
  'shared_login' | 'own_request' | 'not_waiting' | 'wrong_role' | 'signed_already';

/** Why this login may not sign the request's next step now; null when it may. */
export function whyNotSign(c: SignerCheck): SignRefusal | null {
  if (c.shared) return 'shared_login';
  if (c.isOwner) return 'own_request';
  const next = nextStep(c.steps, c.signoffs, c.size);
  if (!next) return 'not_waiting';
  if (c.signoffs.some((s) => s.by_login === c.loginId)) return 'signed_already';
  if (!(next.roles as readonly string[]).includes(c.role)) return 'wrong_role';
  return null;
}

export const maySign = (c: SignerCheck): boolean => whyNotSign(c) === null;

/** The trail with one more decision on the next step. Throws when the signer may not sign. */
export function sign(
  c: SignerCheck,
  d: { decision: Signoff['decision']; at: string; note?: string | null },
): Signoff[] {
  const why = whyNotSign(c);
  if (why) throw new Error(`cannot sign: ${why}`);
  const next = nextStep(c.steps, c.signoffs, c.size)!;
  return [
    ...c.signoffs,
    {
      step: next.key,
      decision: d.decision,
      by_login: c.loginId,
      at: d.at,
      note: d.note?.trim() ? d.note.trim() : null,
    },
  ];
}
