import type { QueryClient } from '@tanstack/react-query';
import type { TFunction } from 'i18next';
import type { AccessRole } from '@uptimo/shared/access';
import type { LoginAdmin, PersonAdmin } from '@uptimo/shared/people';
import type { CrudBulkAction, CrudCtx, CrudSelect, CrudSpec } from '../../../patterns/crud-spec.js';
import { LEVEL_RANK, levelState, personalLogin } from './access-cell.js';
import { levelMover } from './access-save.js';
import { LEVELS, standingOf, type Level } from './levels.js';

type Access = { roles: AccessRole[]; logins: LoginAdmin[] };

/** Where a person stands: a level, rights of their own, or no login yet. */
export function levelKey(person: PersonAdmin, access: Access): Level | 'own' | 'none' {
  const login = personalLogin(access.logins, person.id);
  if (!login) return 'none';
  return standingOf(login, access.roles).level ?? 'own';
}

const levelWord = (key: Level | 'own' | 'none', c: CrudCtx) => {
  if (key === 'engineer') return c.t('people.level.engineer');
  if (key === 'own') return c.t('people.level.own');
  if (key === 'none') return c.t('people.login.none');
  return c.t(`people.role.${key}`);
};

/** The level filter (S81), a dropdown beside the team's: each level, rights of their own, and no login. */
const levelSelect = (access: Access): CrudSelect<PersonAdmin> => ({
  key: 'level',
  labelKey: 'people.level',
  allKey: 'people.levelAll',
  value: (row, c) => levelWord(levelKey(row, access), c),
});

/**
 * "Set level" over the ticked people (S81): the confirmation names each person and the level they are on now. A
 * person with no login is refused by name, so nobody is skipped silently; give them a login first.
 */
function setLevel(access: Access, client: QueryClient, t: TFunction): CrudBulkAction<PersonAdmin> {
  const move = levelMover(access.roles);
  return {
    id: 'level',
    labelKey: 'people.bulk.level',
    titleKey: 'people.bulk.level.title',
    hintKey: 'people.bulk.level.hint',
    field: {
      name: 'level',
      labelKey: 'people.level',
      choices: (c) => LEVELS.map((key) => ({ value: key, label: levelWord(key, c) })),
    },
    preview: (rows, c) =>
      c.t('people.bulk.level.who', {
        list: rows.map((row) => `${row.name} (${levelWord(levelKey(row, access), c)})`).join(', '),
      }),
    run: async (row, values) => {
      const login = personalLogin(access.logins, row.id);
      if (!login) throw new Error(t('people.bulk.level.noLogin', { name: row.name }));
      await move(login, values.level as Level);
      await Promise.all(
        ['logins', 'access'].map((key) => client.invalidateQueries({ queryKey: [key] })),
      );
    },
  };
}

const TEAM_ORDER = ['maintenance', 'production', 'vendor'];
const rankOf = (person: PersonAdmin, access: Access) =>
  LEVEL_RANK.indexOf(levelState(person, access.roles, access.logins));
const padded = (n: number) => String(Math.max(n, 0)).padStart(2, '0');

/**
 * The list's order (29 Dec): switched-off people last, then by team, and inside a team the admins and heads first and
 * people with no login after everyone with one; names A to Z within a level.
 */
export const teamOrder = (person: PersonAdmin, access: Access): string =>
  [
    person.active ? '0' : '1',
    padded(TEAM_ORDER.indexOf(person.team)),
    padded(rankOf(person, access)),
    person.name.toLocaleLowerCase(),
  ].join('|');

/** Who can sign in, who has no login, who is switched off: one chip each, with its count, over the list. */
function statusChips(access: Access) {
  const state = (row: PersonAdmin) => levelState(row, access.roles, access.logins);
  return (c: CrudCtx) => [
    {
      code: 'login',
      name: c.t('people.chip.login'),
      test: (row: PersonAdmin) => !['none', 'off'].includes(state(row)),
    },
    {
      code: 'none',
      name: c.t('people.login.none'),
      test: (row: PersonAdmin) => state(row) === 'none',
    },
    {
      code: 'off',
      name: c.t('people.level.off'),
      test: (row: PersonAdmin) => state(row) === 'off',
    },
  ];
}

/** The People spec with its order, status chips, the level filter and "Set level", from this plant's access map. */
export function withLevels(
  spec: CrudSpec<PersonAdmin>,
  access: Access,
  client: QueryClient,
  t: TFunction,
): CrudSpec<PersonAdmin> {
  const sorts: Record<string, (row: PersonAdmin) => string> = {
    'people.teamCell': (row) => teamOrder(row, access),
    'people.level': (row) => padded(rankOf(row, access)),
  };
  return {
    ...spec,
    columns: (spec.columns ?? []).map((column) =>
      sorts[column.labelKey] ? { ...column, sortKey: sorts[column.labelKey] } : column,
    ),
    filter: { allKey: 'people.chip.all', options: () => [], of: () => null },
    chips: statusChips(access),
    selects: (c) => [...(spec.selects?.(c) ?? []), levelSelect(access)],
    bulk: { actions: [setLevel(access, client, t), ...(spec.bulk?.actions ?? [])] },
  };
}
