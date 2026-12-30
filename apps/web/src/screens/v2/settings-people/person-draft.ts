import { useState } from 'react';
import type { AccessRole } from '@uptimo/shared/access';
import type { LoginAdmin, PersonAdmin } from '@uptimo/shared/people';
import { sameGrants } from './areas.js';
import {
  LEVELS,
  grantsOfLevel,
  loginsOnLevel,
  planAccess,
  standingOf,
  type AccessPlan,
  type Level,
} from './levels.js';

export type PersonProps = {
  person: PersonAdmin;
  people: readonly PersonAdmin[];
  roles: AccessRole[];
  logins: LoginAdmin[];
  adminFloor: readonly string[];
  onClose: () => void;
};

/** Where a login stands when the page opens; someone on rights of their own starts on their role's base level. */
function start(login: LoginAdmin | undefined, roles: AccessRole[]) {
  const now = login ? standingOf(login, roles) : undefined;
  const base = now?.role?.base ?? '';
  const fromBase = (LEVELS as readonly string[]).includes(base) ? (base as Level) : null;
  return { now, level: now?.level ?? fromBase, grants: now?.role?.capabilities ?? [] };
}

function othersOn(p: PersonProps, level: Level | null, login: LoginAdmin | undefined) {
  if (!level) return [];
  const on = loginsOnLevel(level, p.logins, p.roles);
  // "everyone" also moves this person onto the level when they stand elsewhere today
  const all = login && !on.some((l) => l.id === login.id) ? [login, ...on] : on;
  return all.map((l) => ({
    id: l.id,
    name: p.people.find((person) => person.id === l.personId)?.name ?? l.username,
  }));
}

/**
 * The person page's draft: the level and rights shown, what Save would do, and who else it reaches. Nothing is
 * sent from here; the page shows the plan and Save carries it out.
 */
export function usePersonDraft(p: PersonProps) {
  const login = p.logins.find((l) => l.personId === p.person.id && !l.shared);
  const first = start(login, p.roles);
  const [level, setLevel] = useState<Level | null>(first.level);
  const [grants, setGrants] = useState<string[]>(first.grants);
  const [everyone, setEveryone] = useState(false);
  const [saved, setSaved] = useState(false);
  const pick = (key: Level) => {
    setLevel(key);
    setGrants(grantsOfLevel(key, p.roles));
    setSaved(false);
  };
  const edit = (next: string[]) => {
    setGrants(next);
    setSaved(false);
  };
  const plan: AccessPlan =
    login && level
      ? planAccess({ login, level, grants, everyone, logins: p.logins, roles: p.roles })
      : { kind: 'none' };
  return {
    login,
    now: first.now,
    startGrants: first.grants,
    level,
    grants,
    everyone,
    setEveryone,
    saved,
    setSaved,
    pick,
    edit,
    plan,
    differs: level !== null && !sameGrants(grants, grantsOfLevel(level, p.roles)),
    others: othersOn(p, level, login),
    keep: level === 'admin' ? p.adminFloor : [],
  };
}
