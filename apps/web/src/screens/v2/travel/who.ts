import type { TFunction } from 'i18next';
import type { ApproverRole } from '@uptimo/shared/approval-steps';
import { whoOf } from '../approvals/requests-model.js';

/** "a supervisor", "a head, the plant head or an admin": who a waiting claim waits for, the same words as leave. */
export function waitsFor(t: TFunction, roles: readonly string[] | null | undefined): string | null {
  if (!roles || roles.length === 0) return null;
  return t(`requests.who.${whoOf(roles as readonly ApproverRole[])}`);
}
