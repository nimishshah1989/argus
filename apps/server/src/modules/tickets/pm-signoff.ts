import type { PmSignoffs, PmSignSlot } from '@uptimo/shared';
import { PM_SIGN_SLOTS } from '@uptimo/shared';

/**
 * Who signs where on a filed PM report (ADR 0276 rule 5, form CE-MTN-F-10). The maintenance supervisor signs the
 * work; production takes the machine back (an operator signing as themself, a supervisor, the plant head); the
 * maintenance head or works manager (head, plant head) reviews it. An admin may sign any place.
 */
const SIGNERS: Record<PmSignSlot, readonly string[]> = {
  maintenance: ['supervisor', 'head', 'admin'],
  production: ['operator', 'supervisor', 'plant_head', 'admin'],
  review: ['head', 'plant_head', 'admin'],
};

/** Why this person may not sign this place now; null when they may. */
export function pmSignProblem(
  signoffs: PmSignoffs,
  slot: PmSignSlot,
  signer: { role: string; personId: string | null; shared?: boolean },
): { status: 403 | 409; message: string } | null {
  // A shared floor phone is many people under one name: a signature from it would name the wrong person.
  if (!signer.personId || signer.shared)
    return { status: 403, message: 'Sign in as yourself to sign a PM report' };
  if (!SIGNERS[slot].includes(signer.role))
    return { status: 403, message: 'This place on the PM report is not yours to sign' };
  if (signoffs[slot])
    return { status: 409, message: 'This place on the PM report is already signed' };
  const before = BEFORE[slot];
  if (before && !signoffs[before]) return { status: 409, message: ORDER_MESSAGE[slot] };
  const twice = APART[slot].find((other) => signoffs[other]?.personId === signer.personId);
  if (twice)
    return { status: 409, message: `One person cannot sign for both ${slot} and ${twice}` };
  return null;
}

/** The order the form is signed in: maintenance, then production takes the machine back, then the review. */
const BEFORE: Record<PmSignSlot, PmSignSlot | null> = {
  maintenance: null,
  production: 'maintenance',
  review: 'production',
};
const ORDER_MESSAGE: Record<PmSignSlot, string> = {
  maintenance: '',
  production: 'Maintenance signs the PM report before production takes it',
  review: 'Production takes the machine back before the PM report is reviewed',
};
/**
 * The places one person may not both sign: whoever signs the work for maintenance does not take the machine back for
 * production, and nobody reviews a report they have signed. A review is never stuck by this: the head, the plant head and
 * the admin may all review.
 */
const APART: Record<PmSignSlot, readonly PmSignSlot[]> = {
  maintenance: ['production', 'review'],
  production: ['maintenance'],
  review: ['maintenance', 'production'],
};

/** The places this person may sign now, in the form's order (the job's detail shows a button for each). */
export function pmSignable(
  signoffs: PmSignoffs,
  signer: { role: string; personId: string | null; shared?: boolean },
): PmSignSlot[] {
  return PM_SIGN_SLOTS.filter((slot) => pmSignProblem(signoffs, slot, signer) === null);
}

/** Whether this login could sign any place on any PM report; checked before the request body is read. */
export function mayEverSignPm(signer: {
  role: string;
  personId: string | null;
  shared?: boolean;
}): boolean {
  if (!signer.personId || signer.shared) return false;
  return PM_SIGN_SLOTS.some((slot) => SIGNERS[slot].includes(signer.role));
}
