import type { AccessRole } from '@uptimo/shared/access';
import type { LoginAdmin } from '@uptimo/shared/people';
import { AREAS, sameGrants } from './areas.js';

/**
 * Levels (S81): the built-in roles a plant already has, plus Engineer, which Bhaven asked for (29 Dec): a supervisor
 * who also gets the whole of Analytics. Engineer is a plant-made role (ADR 0130) the page makes the first time it is
 * given, so no built-in role changes and nobody's rights move when this page ships.
 */
export const LEVELS = [
  'operator',
  'technician',
  'supervisor',
  'engineer',
  'head',
  'plant_head',
  'admin',
] as const;
export type Level = (typeof LEVELS)[number];

/** The name the plant-made Engineer role is saved under, and found by. */
export const ENGINEER_NAME = 'Engineer';
export const ENGINEER_BASE = 'supervisor';

const ANALYTICS: string[] = Object.values(AREAS.analytics).flat();

/** Where a login stands: on a built-in role, or on a plant-made one (Engineer or one made for a few people). */
export type Standing = { level: Level | null; role: AccessRole | undefined };

export const builtIn = (roles: readonly AccessRole[], key: string) =>
  roles.find((role) => role.system && role.key === key);
export const engineerRole = (roles: readonly AccessRole[]) =>
  roles.find((role) => !role.system && role.name === ENGINEER_NAME);

export function standingOf(login: LoginAdmin, roles: readonly AccessRole[]): Standing {
  if (login.accessRoleId) {
    const role = roles.find((r) => r.id === login.accessRoleId);
    return { level: role?.name === ENGINEER_NAME ? 'engineer' : null, role };
  }
  const level = (LEVELS as readonly string[]).includes(login.role) ? (login.role as Level) : null;
  return { level, role: builtIn(roles, login.role) };
}

/** What a level holds at this plant today; Engineer before it exists is the supervisor's rights plus Analytics. */
export function grantsOfLevel(level: Level, roles: readonly AccessRole[]): string[] {
  if (level === 'engineer') {
    const made = engineerRole(roles);
    if (made) return made.capabilities;
    const base = builtIn(roles, ENGINEER_BASE)?.capabilities ?? [];
    return [...new Set([...base, ...ANALYTICS])];
  }
  return builtIn(roles, level)?.capabilities ?? [];
}

export const baseOfLevel = (level: Level): string => (level === 'engineer' ? ENGINEER_BASE : level);

/** The logins that stand on a level now: what "everyone at this level" would change. */
export function loginsOnLevel(
  level: Level,
  logins: readonly LoginAdmin[],
  roles: readonly AccessRole[],
): LoginAdmin[] {
  return logins.filter((login) => login.active && standingOf(login, roles).level === level);
}

/** A plant-made role already holding exactly these rights on this base, to reuse instead of making another. */
export function matchingRole(
  roles: readonly AccessRole[],
  base: string,
  grants: readonly string[],
): AccessRole | undefined {
  return roles.find(
    (role) => !role.system && role.base === base && sameGrants(role.capabilities, grants),
  );
}

/**
 * What saving a person's access does, settled before anything is sent:
 * - `level`: the person moves onto a level as it stands (nothing else changes);
 * - `everyone`: the level itself changes, for every login on it (the page lists them first);
 * - `only`: this person gets their own rights, on a plant-made role reused or made for them.
 */
export type AccessPlan =
  | { kind: 'none' }
  | { kind: 'level'; level: Level; grants: string[] }
  | { kind: 'everyone'; level: Level; grants: string[]; logins: LoginAdmin[] }
  | {
      kind: 'only';
      level: Level;
      grants: string[];
      reuse: AccessRole | undefined;
      own: AccessRole | undefined;
    };

type PlanAsk = {
  login: LoginAdmin;
  level: Level;
  grants: readonly string[];
  everyone: boolean;
  logins: readonly LoginAdmin[];
  roles: readonly AccessRole[];
};

/** "Only this person": reuse a role with these rights, change their own one in place, or make one. */
function onlyPlan(ask: PlanAsk, own: AccessRole | undefined): AccessPlan {
  const base = baseOfLevel(ask.level);
  if (own && own.base === base && sameGrants(own.capabilities, ask.grants)) return { kind: 'none' };
  const reuse = matchingRole(ask.roles, base, ask.grants);
  // a role made earlier for this person alone is changed in place rather than left behind unused
  const mine = !reuse && own && own.logins <= 1 && own.base === base ? own : undefined;
  return { kind: 'only', level: ask.level, grants: [...ask.grants], reuse, own: mine };
}

export function planAccess(ask: PlanAsk): AccessPlan {
  const { login, level, grants, roles } = ask;
  const now = standingOf(login, roles);
  const fits = sameGrants(grants, grantsOfLevel(level, roles));
  const engineerMissing = level === 'engineer' && !engineerRole(roles);
  if (fits && now.level === level && !engineerMissing) return { kind: 'none' };
  if (fits) return { kind: 'level', level, grants: [...grants] };
  if (ask.everyone)
    return {
      kind: 'everyone',
      level,
      grants: [...grants],
      logins: loginsOnLevel(level, ask.logins, roles),
    };
  const own = now.role && !now.role.system && now.level === null ? now.role : undefined;
  return onlyPlan(ask, own);
}
