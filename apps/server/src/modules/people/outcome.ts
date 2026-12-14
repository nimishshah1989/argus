import type { PoolClient } from 'pg';
import { has, passwordProblem, type Role } from '@uptimo/domain';
import { apiError, type ErrorBody, type ErrorCode } from '@uptimo/shared';
import {
  grantsOf,
  lockPeopleWrites,
  loginAdminById,
  loginCapabilities,
  passwordMessage,
  personAdminById,
} from '../identity/index.js';

export type Tx = Pick<PoolClient, 'query'>;
export interface Actor {
  tenantId: string;
  loginId: string;
}
export type Outcome<T> =
  { ok: true; status: 200 | 201; value: T } | { ok: false; status: number; error: ErrorBody };

export const done = <T>(value: T, status: 200 | 201 = 200): Outcome<T> => ({
  ok: true,
  status,
  value,
});

export const fail = (
  status: number,
  code: ErrorCode,
  message: string,
  field?: string,
): Outcome<never> => ({ ok: false, status, error: apiError(code, message, field) });

export const lastAdmin = () =>
  fail(409, 'conflict', 'At least one admin login must stay switched on', 'role');

export function weakPassword(
  password: string,
  username: string,
  field: string,
): Outcome<never> | null {
  const problem = passwordProblem(password, username);
  return problem ? fail(422, 'validation', passwordMessage(problem), field) : null;
}

/**
 * Takes the one-writer-at-a-time lock for the customer, then checks that the admin who asked may still manage people
 * (`people.manage`, ADR 0130): the sign-in was checked before the lock, and the admin may have been switched off or
 * demoted, or the role may have lost the capability, while waiting.
 */
export async function lockAsAdmin(tx: Tx, actor: Actor): Promise<Outcome<never> | null> {
  await lockPeopleWrites(tx, actor.tenantId);
  const me = await loginAdminById(tx, actor.loginId);
  const person = me?.personId ? await personAdminById(tx, me.personId) : undefined;
  const held = await loginCapabilities(tx, actor.loginId);
  const manages = held
    ? has({ role: held.role as Role, grants: grantsOf(held) }, 'people.manage')
    : false;
  const stillAdmin = me && me.active && !me.shared && manages && person?.active;
  return stillAdmin ? null : fail(403, 'forbidden', 'You do not have permission for this action');
}
