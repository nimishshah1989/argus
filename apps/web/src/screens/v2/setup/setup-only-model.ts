import { SETUP_ONLY_CAPABILITIES } from '@uptimo/domain';
import type { AccessRole } from '@uptimo/shared/access';
import type { LoginAdmin } from '@uptimo/shared/people';

/** The name the plant-made "Setup only" role is saved under, and found by (ADR 0365). */
export const SETUP_ONLY_NAME = 'Setup only';
/** The built-in role it works like: the one that holds least. */
export const SETUP_ONLY_BASE = 'operator';

/** The plant's "Setup only" role, if it has made one. */
export const setupOnlyRole = (roles: readonly AccessRole[]): AccessRole | undefined =>
  roles.find((role) => !role.system && role.name === SETUP_ONLY_NAME);

/** What the role is made with: setup filling and the emergency button, nothing else. */
export const setupOnlyGrants = (): string[] => [...SETUP_ONLY_CAPABILITIES];

/** Logins on the role now, by username. */
export const onSetupOnly = (
  logins: readonly LoginAdmin[],
  role: AccessRole | undefined,
): LoginAdmin[] =>
  role ? logins.filter((login) => login.active && login.accessRoleId === role.id) : [];

/**
 * Logins that may be put on it: on, personal (a load must name one person), not on it yet, and not an admin's (an admin
 * moved here would lose the People page).
 */
export const mayBecomeSetupOnly = (
  logins: readonly LoginAdmin[],
  role: AccessRole | undefined,
): LoginAdmin[] =>
  logins
    .filter(
      (login) =>
        login.active &&
        !login.shared &&
        login.role !== 'admin' &&
        (!role || login.accessRoleId !== role.id),
    )
    .sort((a, b) => a.username.localeCompare(b.username));
