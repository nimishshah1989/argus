import { randomInt } from 'node:crypto';
import type { PoolClient } from 'pg';
import { SETUP_LOGIN_ROLES, type LoginCreate, type SetupHandout } from '@uptimo/shared';
import type { Refusal } from '../../../kernel/index.js';
import { listLoginAdmin, listPersonAdmin } from '../../identity/index.js';
import { createLogin } from '../../people/index.js';
import { fold, type StepRunner } from './step-kit.js';

/**
 * The logins file (ADR 0356): one sign-in per person on the People list, made through the People page's own create,
 * so its checks hold (never above the uploader's own level, a person who is switched off gets none). There is no
 * password column: each new login gets a one-time password the app makes, shown once after Load and changed at the
 * first sign-in. A username that exists is never changed or reset by a file.
 */

const ROLE_BY_WORD = new Map(
  Object.entries(SETUP_LOGIN_ROLES).map(([word, role]) => [fold(word), role]),
);
/** No 0/O, 1/l/I: a password read off a sheet is typed right the first time. */
const LETTERS = 'abcdefghjkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const oneTimePassword = (): string =>
  Array.from({ length: 12 }, () => LETTERS[randomInt(LETTERS.length)]).join('');

/** The one-time passwords one Load made, by its transaction: the apply reply hands them out once. */
const HANDOUTS = new WeakMap<PoolClient, SetupHandout[]>();
export const takeHandout = (tx: PoolClient): SetupHandout[] => {
  const made = HANDOUTS.get(tx) ?? [];
  HANDOUTS.delete(tx);
  return made;
};

const outcome = (made: Awaited<ReturnType<typeof createLogin>>): Refusal =>
  made.ok ? { status: made.status, body: made.value } : { status: made.status, body: made.error };

export const logins: StepRunner = {
  async load(tx) {
    const people = (await listPersonAdmin(tx)).filter((p) => p.active);
    const held = await listLoginAdmin(tx);
    return (values) => {
      const role = ROLE_BY_WORD.get(fold(values.role));
      if (!role) return `Level must be one of: ${Object.keys(SETUP_LOGIN_ROLES).join(', ')}.`;
      const same = people.filter((p) => fold(p.name) === fold(values.person));
      if (same.length === 0)
        return `Nobody called "${values.person}" is on the People list. Load the People file first.`;
      if (same.length > 1)
        return `${same.length} people are called "${values.person}". Give this one a login on the People page.`;
      const username = String(values.username ?? '')
        .trim()
        .toLowerCase();
      const existing = held.find((l) => l.username === username);
      if (existing && (existing.personId !== same[0]!.id || existing.role !== role))
        return `The username "${username}" is taken by another login. A file never changes a login; use the People page.`;
      return {
        label: `${values.person}: ${username}`,
        key: username,
        names: ['username', 'personId', 'role', 'person'],
        existing: existing as unknown as Record<string, unknown> | undefined,
        body: { username, role, personId: same[0]!.id, person: values.person },
      };
    };
  },
  count: async (tx) => (await listLoginAdmin(tx)).filter((l) => !l.shared).length,
  async create(tx, ctx, body) {
    const password = oneTimePassword();
    const login: LoginCreate = {
      username: body.username as string,
      role: body.role as LoginCreate['role'],
      shared: false,
      personId: body.personId as string,
      temporaryPassword: password,
    };
    const made = await createLogin(tx, ctx, login);
    if (made.ok) {
      const list = HANDOUTS.get(tx) ?? [];
      list.push({ person: String(body.person), username: login.username, password });
      HANDOUTS.set(tx, list);
    }
    return outcome(made);
  },
  update: async () => ({
    status: 409,
    body: { error: { message: 'A file never changes a login; use the People page.' } },
  }),
  from: { personId: 'person' },
};
