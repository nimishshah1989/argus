import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { AccessMap, AccessRole } from '@uptimo/shared/access';
import type { LoginAdmin, PersonAdmin } from '@uptimo/shared/people';
import { http } from '../../../data/index.js';
import {
  ENGINEER_NAME,
  baseOfLevel,
  engineerRole,
  grantsOfLevel,
  type AccessPlan,
  type Level,
} from './levels.js';

const ROLES = '/api/v1/access/roles';
const send = <T>(path: string, method: string, body: unknown) =>
  http<T>(path, { method, body: JSON.stringify(body) });
const putLogin = (id: string, body: Record<string, unknown>) =>
  send<LoginAdmin>(`/api/v1/logins/${encodeURIComponent(id)}`, 'PUT', body);
const makeRole = (name: string, base: string, capabilities?: string[]) =>
  send<AccessRole>(ROLES, 'POST', { name, base, ...(capabilities ? { capabilities } : {}) });
const putRole = (key: string, capabilities: string[]) =>
  send<AccessRole>(`${ROLES}/${encodeURIComponent(key)}`, 'PUT', { capabilities });

const NO_ROLES: AccessRole[] = [];
const NO_LOGINS: LoginAdmin[] = [];

/** The plant's access map and every login: what the People page's switches are drawn from. */
export function useAccessData(enabled: boolean) {
  const map = useQuery({
    queryKey: ['access'],
    queryFn: () => http<AccessMap>('/api/v1/access'),
    enabled,
  });
  const logins = useQuery({
    queryKey: ['logins', 'lookup'],
    queryFn: async () => (await http<{ items: LoginAdmin[] }>('/api/v1/logins')).items,
    enabled,
  });
  return {
    roles: map.data?.roles ?? NO_ROLES,
    adminFloor: map.data?.adminFloor ?? [],
    logins: logins.data ?? NO_LOGINS,
    ready: map.isSuccess && logins.isSuccess,
  };
}

/** The Engineer role, made once with the rights the page showed, then found by name. */
async function engineer(roles: readonly AccessRole[], grants: string[]): Promise<AccessRole> {
  return engineerRole(roles) ?? makeRole(ENGINEER_NAME, baseOfLevel('engineer'), grants);
}

/** Puts a login on a level: a built-in role by name, Engineer by its plant-made role. */
async function moveTo(
  login: LoginAdmin,
  level: Level,
  roles: readonly AccessRole[],
  grants: string[],
) {
  if (level !== 'engineer') return putLogin(login.id, { role: level, accessRoleId: null });
  const role = await engineer(roles, grants);
  return putLogin(login.id, { role: role.base, accessRoleId: role.id });
}

/**
 * Moves many logins onto one level (the People bulk bar). Engineer is made at most once however many rows run at
 * the same time; each row is then one login change.
 */
export function levelMover(roles: readonly AccessRole[]) {
  let made: Promise<AccessRole> | undefined;
  return async (login: LoginAdmin, level: Level) => {
    if (level !== 'engineer') return putLogin(login.id, { role: level, accessRoleId: null });
    made ??= engineer(roles, grantsOfLevel('engineer', roles));
    const role = await made;
    return putLogin(login.id, { role: role.base, accessRoleId: role.id });
  };
}

/**
 * Carries out a plan the person has already seen. Each step is one existing API call (ADR 0130), so a refusal
 * (the admin floor, a name already taken) comes back as the server's own message.
 */
export type PlanRun = {
  plan: AccessPlan;
  login: LoginAdmin;
  person: PersonAdmin;
  roles: readonly AccessRole[];
  name: (level: Level) => string;
};

export async function runPlan({ plan, login, person, roles, name }: PlanRun): Promise<void> {
  if (plan.kind === 'none') return;
  if (plan.kind === 'level') {
    await moveTo(login, plan.level, roles, plan.grants);
    return;
  }
  if (plan.kind === 'everyone') {
    if (plan.level === 'engineer' && !engineerRole(roles)) await engineer(roles, plan.grants);
    else
      await putRole(plan.level === 'engineer' ? engineerRole(roles)!.key : plan.level, plan.grants);
    await moveTo(login, plan.level, roles, plan.grants);
    return;
  }
  const role =
    plan.reuse ??
    (plan.own
      ? await putRole(plan.own.key, plan.grants)
      : await makeRole(
          `${name(plan.level)} · ${person.name}`,
          baseOfLevel(plan.level),
          plan.grants,
        ));
  await putLogin(login.id, { role: role.base, accessRoleId: role.id });
}

/** Saving refreshes everything the switches, the list and this login's own menu read. */
export function useRunPlan(onDone: () => void) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: runPlan,
    onSettled: async () => {
      await Promise.all(
        ['access', 'logins', 'people', 'me'].map((key) =>
          client.invalidateQueries({ queryKey: [key] }),
        ),
      );
    },
    onSuccess: onDone,
  });
}

/** "Give login": a personal login on the person's level, with a temporary password they change at first sign-in. */
export async function giveLogin(ask: {
  person: PersonAdmin;
  username: string;
  temporaryPassword: string;
  level: Level;
  roles: readonly AccessRole[];
  grants: string[];
}): Promise<LoginAdmin> {
  const made = ask.level === 'engineer' ? await engineer(ask.roles, ask.grants) : undefined;
  return send<LoginAdmin>('/api/v1/logins', 'POST', {
    username: ask.username,
    role: made?.base ?? ask.level,
    shared: false,
    personId: ask.person.id,
    temporaryPassword: ask.temporaryPassword,
    ...(made ? { accessRoleId: made.id } : {}),
  });
}

/** A new temporary password, or the login switched off or back on (on needs a new password, as the API asks). */
export const patchLogin = (id: string, body: { temporaryPassword?: string; active?: boolean }) =>
  putLogin(id, body);
