import type { MessageKey } from '@uptimo/shared/i18n';
import { ApiError } from '../../../api.js';
import { homeOf } from '../../../roles.js';

/** `/login?signedOut=1` is where the data layer sends a refused session. */
export const SIGNED_OUT_PARAM = 'signedOut';

/** Who signed in, as far as where they go next is concerned. */
export type SignedIn = {
  role: string;
  shared: boolean;
  actingPersonId?: string | null;
  grants?: readonly string[] | null;
};

/**
 * What the screen says when sign-in fails: no reply at all (not an `ApiError`) is `signin.unreachable`; `rate_limited`
 * is `signin.tooMany`; `not_found` is `signin.unknownCompany`; `internal` is `signin.serverProblem`; anything else is
 * `login.failed` (a wrong username or password). Moved unchanged from v1 `faces/signin/parts.tsx`.
 */
export function signInError(error: unknown): MessageKey {
  if (!(error instanceof ApiError)) return 'signin.unreachable';
  if (error.code === 'rate_limited') return 'signin.tooMany';
  if (error.code === 'not_found') return 'signin.unknownCompany';
  if (error.code === 'internal') return 'signin.serverProblem';
  return 'login.failed';
}

/** Sign in may be pressed: a username that is not blank once trimmed, and any password (passwords are never trimmed). */
export function readyToSignIn(username: string, password: string): boolean {
  return Boolean(username.trim() && password);
}

/**
 * Where a successful sign-in goes. A shared login with nobody acting asks "Who is using this phone?" (`/who`), unless
 * the login must change its temporary password first: then null (stay; the data layer opens `/password`). Everyone
 * else goes to their home (`homeOf` in `roles.ts`): a "Setup only" login to the setup sheet, the rest to their role's page.
 */
export function nextPath(user: SignedIn, mustChangePassword: boolean): string | null {
  if (!user.shared || user.actingPersonId) return homeOf(user);
  return mustChangePassword ? null : '/who';
}
