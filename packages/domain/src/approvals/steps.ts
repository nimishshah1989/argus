import {
  DEFAULT_APPROVAL_STEPS,
  type ApprovalStep,
  type Signoff,
} from '@uptimo/shared/approval-steps';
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

/** The step a waiting request is on, and whether Settings took its own next step out while it waited. */
export type WaitingStep = ApprovalStep & { changed: boolean };

/**
 * The step a request stored as waiting is on. Usually its next step; but a company may remove a step, or raise its
 * size limit, while requests wait on it. Such a request must not sit forever with nobody able to sign: it waits on
 * the last step that still applies (the default head step when none does), which a head, the plant head or an admin
 * may always sign. Null once refused.
 */
export function waitingStep(
  steps: readonly ApprovalStep[],
  signoffs: readonly Signoff[],
  size: number,
): WaitingStep | null {
  if (signoffs.some((s) => s.decision === 'refused')) return null;
  const next = nextStep(steps, signoffs, size);
  if (next) return { ...next, changed: false };
  const last = stepsFor(steps, size).at(-1) ?? DEFAULT_APPROVAL_STEPS[0]!;
  const roles = [...new Set([...last.roles, ...DEFAULT_APPROVAL_STEPS[0]!.roles])];
  return { ...last, roles, changed: true };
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
  /** The request is stored as waiting: it is signed on `waitingStep`, even if Settings took its next step out. */
  waiting?: boolean;
}

export type SignRefusal =
  'shared_login' | 'own_request' | 'not_waiting' | 'wrong_role' | 'signed_already';

const stepToSign = (c: SignerCheck): ApprovalStep | null =>
  c.waiting ? waitingStep(c.steps, c.signoffs, c.size) : nextStep(c.steps, c.signoffs, c.size);

/** Why this login may not sign the request's next step now; null when it may. */
export function whyNotSign(c: SignerCheck): SignRefusal | null {
  if (c.shared) return 'shared_login';
  if (c.isOwner) return 'own_request';
  const next = stepToSign(c);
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
  const next = stepToSign(c)!;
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
