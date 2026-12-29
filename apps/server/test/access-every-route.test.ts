import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { routeTable } from '../src/kernel/index.js';
import { OPEN_TO_ANY_SIGN_IN } from './access-open-routes.js';
import { startPeopleApp, type PeopleApp } from './people-harness.js';

/**
 * Enforcement is on every route, not on the screens (ADR 0130). A login on a role that holds no capability at all
 * calls every route the server has. Each one must refuse it (403), unless the route is on the short list of what any
 * sign-in may do, each with its reason. A new route is swept the day it is added: it fails here until it either
 * refuses a login with nothing or is put on the list by someone who can say why.
 */

let t: PeopleApp;
let nothing: string;

const PUBLIC = new Set([
  'GET /api/v1/health',
  'GET /api/v1/brand',
  'GET /api/v1/brand/logo',
  'POST /api/v1/auth/login',
  // ADR 0340: Floor Mode phones and code screens carry a device token, never a sign-in.
  'POST /api/v1/floor/phone/pair',
  'GET /api/v1/floor/phone/config',
  'POST /api/v1/floor/phone/events',
  'GET /api/v1/floor/screen/codes',
]);

/** A real setting and a real list, so the answer is about the role and not about a name nobody knows. */
const NAMED: Record<string, string> = {
  key: 'features',
  list: 'wait_reason',
  code: 'x',
  scope: 'plant',
};
const fill = (url: string): string =>
  url.replace(/:(\w+)/g, (_all, name: string) => NAMED[name] ?? randomUUID());

async function statusOf(method: string, url: string): Promise<number> {
  const body = method === 'GET' || method === 'DELETE' ? {} : { payload: {} };
  const res = await t.app.inject({
    method: method as 'GET',
    url: fill(url),
    headers: {
      host: 'cosmos.localhost',
      authorization: `Bearer ${nothing}`,
      'idempotency-key': randomUUID(),
      ...('payload' in body ? { 'content-type': 'application/json' } : {}),
    },
    ...body,
  });
  return res.statusCode;
}

beforeAll(async () => {
  t = await startPeopleApp();
  const admin = await t.signIn('admin');
  const role = await t.call('POST', '/api/v1/access/roles', admin, {
    name: 'Nothing at all',
    base: 'technician',
    capabilities: [],
  });
  const person = await t.call('POST', '/api/v1/people', admin, {
    name: 'Nora Nothing',
    team: 'maintenance',
  });
  const temporaryPassword = ['Quiet', 'nothing', 'Plant', '2026'].join('-');
  const login = await t.call('POST', '/api/v1/logins', admin, {
    username: 'nothing',
    role: 'technician',
    accessRoleId: role.json().id,
    shared: false,
    personId: person.json().id,
    temporaryPassword,
  });
  expect(login.statusCode, login.body).toBe(201);
  nothing = await t.signIn('nothing', undefined, temporaryPassword);
}, 120_000);

afterAll(() => t.stop());

describe('a login whose role holds nothing', () => {
  it('is refused by every route that is not open to any sign-in', async () => {
    const routes = routeTable(t.app)
      .filter((route) => route.method !== 'HEAD')
      .map((route) => `${route.method} ${route.url}`)
      .filter((key) => !PUBLIC.has(key))
      .sort();
    const gated = routes.filter((key) => !(key in OPEN_TO_ANY_SIGN_IN));
    const notRefused: string[] = [];
    for (const key of gated) {
      const [method = '', url = ''] = key.split(' ');
      const status = await statusOf(method, url);
      if (status !== 403) notRefused.push(`${key} answered ${status}`);
    }
    expect(notRefused).toEqual([]);
    // the list names only routes that exist, so a removed route cannot linger on it
    expect(Object.keys(OPEN_TO_ANY_SIGN_IN).filter((key) => !routes.includes(key))).toEqual([]);
  });
});
