import {
  CAPABILITIES,
  cleanGrants,
  isCapability,
  levelOf,
  withLevel,
  type AccessLevel,
  type AccessModule,
} from '@uptimo/domain';
import type { AccessMap, AccessRole } from '@uptimo/shared/access';
import type { LoginAdmin } from '@uptimo/shared/people';

/** What the admin is editing for one role before Save: its name (plant-made roles only) and what it holds. */
export interface Draft {
  name: string;
  capabilities: string[];
}

/** One right inside a part of the app, as the detail list draws it. */
export interface RightRow {
  key: string;
  kind: 'view' | 'edit';
  held: boolean;
  /** Never taken from the built-in admin (the server refuses it too), so the box is ticked and fixed. */
  locked: boolean;
}

/** One line of the grid: a part of the app, the level this role holds there, and its rights. */
export interface PartRow {
  id: AccessModule;
  level: AccessLevel;
  held: number;
  count: number;
  rights: RightRow[];
  /** The levels this part can be set to: a part with nothing to change (Money, Analytics) offers None and View. */
  levels: SetLevel[];
}

export type SetLevel = Exclude<AccessLevel, 'custom'>;

export const draftOf = (role: AccessRole): Draft => ({
  name: role.name ?? '',
  capabilities: cleanGrants(role.capabilities),
});

/** The rights a role can never lose: the admin floor, on the built-in admin only. */
export function lockedFor(role: AccessRole, map: AccessMap): readonly string[] {
  return role.system && role.key === 'admin' ? map.adminFloor : [];
}

/** The grid for one role: every part the server lists, in its order. */
export function partRows(map: AccessMap, role: AccessRole, held: readonly string[]): PartRow[] {
  const locked = lockedFor(role, map);
  return map.modules.map((part) => {
    const rights = part.capabilities.map((c) => ({
      key: c.key,
      kind: c.level,
      held: held.includes(c.key),
      locked: locked.includes(c.key),
    }));
    const canEdit = rights.some((r) => r.kind === 'edit');
    const level = levelOf(held, part.id as AccessModule);
    return {
      id: part.id as AccessModule,
      // where every right is a "see" right, holding them all is View: there is no Edit to hold
      level: level === 'edit' && !canEdit ? 'view' : level,
      levels: canEdit ? ['none', 'view', 'edit'] : ['none', 'view'],
      held: rights.filter((r) => r.held).length,
      count: rights.length,
      rights,
    };
  });
}

/** One part set to a level; what is locked stays, so the admin's own part can read Custom but never empties. */
export function setLevel(
  held: readonly string[],
  part: AccessModule,
  level: SetLevel,
  locked: readonly string[],
): string[] {
  return cleanGrants([...withLevel(held, part, level), ...locked]);
}

/** One right ticked or unticked; a locked one does not move. */
export function toggleRight(
  held: readonly string[],
  key: string,
  locked: readonly string[],
): string[] {
  if (locked.includes(key) || !isCapability(key)) return cleanGrants(held);
  return cleanGrants(held.includes(key) ? held.filter((k) => k !== key) : [...held, key]);
}

const same = (a: readonly string[], b: readonly string[]) =>
  a.length === b.length && cleanGrants(a).every((key, i) => key === cleanGrants(b)[i]);

/** Something to save: the rights differ, or a plant-made role has a new (non-empty) name. */
export function isDirty(role: AccessRole, draft: Draft): boolean {
  const renamed = !role.system && draft.name.trim() !== (role.name ?? '');
  return renamed || !same(role.capabilities, draft.capabilities);
}

/** The body of the save: only what changed, as the server's patch wants it. */
export function patchOf(
  role: AccessRole,
  draft: Draft,
): { name?: string; capabilities?: string[] } {
  const patch: { name?: string; capabilities?: string[] } = {};
  if (!role.system && draft.name.trim() !== (role.name ?? '')) patch.name = draft.name.trim();
  if (!same(role.capabilities, draft.capabilities)) patch.capabilities = draft.capabilities;
  return patch;
}

/** How many roles differ from the built-in rules: a changed built-in one, or any role the plant made. */
export function accessTakeaway(roles: readonly AccessRole[]): { count: number; changed: number } {
  return { count: roles.length, changed: roles.filter((r) => !r.system || r.changed).length };
}

/** The role's tag: built-in, built-in but changed here, or made here. */
export const roleTag = (role: AccessRole): 'builtIn' | 'changed' | 'made' =>
  !role.system ? 'made' : role.changed ? 'changed' : 'builtIn';

/** A plant-made role with no login on it can go; a built-in one never. */
export const mayDelete = (role: AccessRole): boolean => !role.system && role.logins === 0;

/** The logins on a plant-made role, by username. */
export function loginsOn(role: AccessRole, logins: readonly LoginAdmin[]): LoginAdmin[] {
  if (!role.id) return [];
  return logins
    .filter((l) => l.accessRoleId === role.id)
    .sort((a, b) => a.username.localeCompare(b.username));
}

/**
 * Who can be given a plant-made role: logins that are on and not on it already. A shared phone is left out when the
 * role works like the admin, as the server refuses a shared admin.
 */
export function candidates(role: AccessRole, logins: readonly LoginAdmin[]): LoginAdmin[] {
  if (!role.id) return [];
  return logins
    .filter((l) => l.active && l.accessRoleId !== role.id && !(role.base === 'admin' && l.shared))
    .sort((a, b) => a.username.localeCompare(b.username));
}

/** Whether a right lets someone see or change: the word the detail list puts beside it. */
export const kindOf = (key: string): 'view' | 'edit' =>
  isCapability(key) ? CAPABILITIES[key].level : 'edit';
