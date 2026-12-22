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
  if (slot === 'production' && !signoffs.maintenance)
    return { status: 409, message: 'Maintenance signs the PM report before production takes it' };
  const other =
    slot === 'production' ? 'maintenance' : slot === 'maintenance' ? 'production' : null;
  if (other && signoffs[other]?.personId === signer.personId)
    return { status: 409, message: 'One person cannot sign for both maintenance and production' };
  return null;
}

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
