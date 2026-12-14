import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { DEFAULT_GRANTS, grantsFor, withLevel } from '@uptimo/domain';
import { VIEW_AS_HEADER, type AccessMap, type AccessRole } from '@uptimo/shared';
import {
  A,
  B,
  PASSWORD,
  ROLES,
  startPeopleApp,
  type PeopleApp,
  type Res,
} from './people-harness.js';

/**
 * The access map (ADR 0130): the plant's admin decides which role holds which capability, and the server judges
 * every request by that answer. The done-check of the work: a new role given view-only on one module is refused
 * an edit on that module's API, and a plant that has changed nothing still runs on DOMAIN §3.
 */

let t: PeopleApp;
let admin: string;

const URL = '/api/v1/access';
const TICKET = {
  kind: 'general',
  workType: 'Civil',
  problem: 'Oil on the floor near the press',
  location: 'Bay 2',
};

interface Ask {
  method: 'GET' | 'POST' | 'PUT' | 'DELETE';
  url: string;
  token: string;
  payload?: object;
  host?: string;
  viewAs?: string;
}

const send = ({ method, url, token, payload, host, viewAs }: Ask): Promise<Res> =>
  t.app.inject({
    method,
    url,
    headers: {
      host: host ?? 'cosmos.localhost',
      ...(payload ? { 'content-type': 'application/json' } : {}),
      'idempotency-key': randomUUID(),
      authorization: `Bearer ${token}`,
      ...(viewAs === undefined ? {} : { [VIEW_AS_HEADER]: viewAs }),
    },
    ...(payload ? { payload } : {}),
  });

const map = async (token = admin): Promise<AccessMap> =>
  (await send({ method: 'GET', url: URL, token })).json();
const roleOf = async (key: string): Promise<AccessRole> =>
  (await map()).roles.find((role) => role.key === key)!;

async function makeRole(name: string, base: string, capabilities?: string[]): Promise<AccessRole> {
  const res = await send({
    method: 'POST',
    url: `${URL}/roles`,
    token: admin,
    payload: { name, base, ...(capabilities ? { capabilities } : {}) },
  });
  expect(res.statusCode, res.body).toBe(201);
  return res.json();
}

/** A personal login holding a plant-made role, made through the people routes; returns its token. */
async function loginWith(role: AccessRole, username: string): Promise<string> {
  const person = await t.call('POST', '/api/v1/people', admin, {
    name: `Person ${username}`,
    team: 'maintenance',
  });
  expect(person.statusCode, person.body).toBe(201);
  const temporaryPassword = ['Quiet', username, 'Plant', '2026'].join('-');
  const login = await t.call('POST', '/api/v1/logins', admin, {
    username,
    role: role.base,
    accessRoleId: role.id,
    shared: false,
    personId: person.json().id,
    temporaryPassword,
  });
  expect(login.statusCode, login.body).toBe(201);
  expect(login.json()).toMatchObject({ role: role.base, accessRoleId: role.id });
  // the temporary password stands in this plant: no forced change is configured in the harness
  return t.signIn(username, undefined, temporaryPassword);
}

beforeAll(async () => {
  t = await startPeopleApp();
  admin = await t.signIn('admin');
}, 120_000);

afterAll(() => t.stop());

describe('a plant that has changed nothing', () => {
  it('lists the seven built-in roles with the DOMAIN §3 capabilities, and stores no row', async () => {
    const { roles, modules, adminFloor } = await map();
    expect(roles.map((role) => role.key)).toEqual([
      'operator',
      'technician',
      'supervisor',
      'head',
      'plant_head',
      'admin',
      'board',
    ]);
    for (const role of roles) {
      expect(role, role.key).toMatchObject({
        system: true,
        changed: false,
        id: null,
        base: role.key,
      });
      expect(role.capabilities, role.key).toEqual(DEFAULT_GRANTS[role.key as 'admin']);
    }
    expect(roles.find((role) => role.key === 'admin')!.logins).toBe(1);
    expect(modules.map((module) => module.id)).toContain('tickets');
    expect(adminFloor).toEqual(['people.manage', 'people.access_map']);
    const rows = await t.db.admin.query('SELECT count(*)::int AS n FROM access_role');
    expect(rows.rows[0].n).toBe(0);
  });

  it('tells each login what it holds when it signs in and on /auth/me', async () => {
    const login = await t.call('POST', '/api/v1/auth/login', undefined, {
      username: 'supervisor',
      password: PASSWORD,
    });
    expect(login.json().user.grants).toEqual(DEFAULT_GRANTS.supervisor);
    const me = await t.call('GET', '/api/v1/auth/me', login.json().token);
    expect(me.json().user).toMatchObject({ grants: DEFAULT_GRANTS.supervisor, accessRole: null });
  });

  it.each(ROLES)('keeps the access map from the %s', async (role) => {
    const token = await t.signIn(role);
    expect((await send({ method: 'GET', url: URL, token })).statusCode).toBe(403);
    const made = await send({
      method: 'POST',
      url: `${URL}/roles`,
      token,
      payload: { name: 'Mine', base: 'admin' },
    });
    expect(made.statusCode).toBe(403);
  });
});

describe('a role the admin makes', () => {
  it('view-only on a module is refused an edit on that module, and allowed once edit is granted', async () => {
    const viewOnly = withLevel([], 'tickets', 'view');
    const role = await makeRole('Store keeper', 'technician', viewOnly);
    expect(role).toMatchObject({ key: 'store_keeper', base: 'technician', system: false });
    expect(role.capabilities).toEqual(grantsFor('tickets', 'view'));
    const token = await loginWith(role, 'store.keeper');

    const me = (await t.call('GET', '/api/v1/auth/me', token)).json().user;
    expect(me).toMatchObject({
      role: 'technician',
      grants: viewOnly,
      accessRole: { id: role.id, name: 'Store keeper' },
    });
    // reading the module still works
    expect((await t.call('GET', '/api/v1/state', token)).statusCode).toBe(200);
    // the edit is refused by the server, whatever the app shows
    const refused = await t.call('POST', '/api/v1/tickets', token, TICKET);
    expect(refused.statusCode, refused.body).toBe(403);
    expect(refused.json().error.code).toBe('forbidden');
    // a built-in technician, who holds the edit, is not refused the same call
    const technician = await t.call(
      'POST',
      '/api/v1/tickets',
      await t.signIn('technician'),
      TICKET,
    );
    expect(technician.statusCode, technician.body).toBe(201);

    const edit = await send({
      method: 'PUT',
      url: `${URL}/roles/${role.key}`,
      token: admin,
      payload: { capabilities: withLevel(viewOnly, 'tickets', 'edit') },
    });
    expect(edit.statusCode, edit.body).toBe(200);
    // the same sign-in, no new login: the next request already carries the new answer
    const allowed = await t.call('POST', '/api/v1/tickets', token, TICKET);
    expect(allowed.statusCode, allowed.body).toBe(201);
  });

  it('can hold what its base never had: a technician-like role that reads analytics', async () => {
    const technician = await t.signIn('technician');
    const figures = '/api/v1/analytics/figures';
    expect((await t.call('GET', figures, technician)).statusCode).toBe(403);
    const role = await makeRole('Reliability tech', 'technician', [
      ...DEFAULT_GRANTS.technician,
      'analytics.view',
    ]);
    const token = await loginWith(role, 'reliability.tech');
    expect((await t.call('GET', figures, token)).statusCode).not.toBe(403);
  });

  it('starts from what its base holds now when no capabilities are sent', async () => {
    const role = await makeRole('Shift lead', 'supervisor');
    expect(role.capabilities).toEqual(DEFAULT_GRANTS.supervisor);
  });

  it('refuses a name already used, an unknown capability and an unknown base', async () => {
    const post = (payload: object) =>
      send({ method: 'POST', url: `${URL}/roles`, token: admin, payload });
    expect((await post({ name: ' store KEEPER ', base: 'head' })).statusCode).toBe(409);
    const bad = await post({ name: 'Ghost', base: 'head', capabilities: ['tickets.fly'] });
    expect(bad.statusCode).toBe(422);
    expect(bad.json().error.field).toBe('capabilities');
    expect((await post({ name: 'Ghost', base: 'owner' })).statusCode).toBe(422);
  });

  it('cannot be removed while a login holds it, and goes once none does', async () => {
    const held = await send({ method: 'DELETE', url: `${URL}/roles/store_keeper`, token: admin });
    expect(held.statusCode).toBe(409);
    const free = await send({ method: 'DELETE', url: `${URL}/roles/shift_lead`, token: admin });
    expect(free.statusCode, free.body).toBe(200);
    expect((await map()).roles.some((role) => role.key === 'shift_lead')).toBe(false);
    const builtIn = await send({ method: 'DELETE', url: `${URL}/roles/supervisor`, token: admin });
    expect(builtIn.statusCode).toBe(404);
  });

  it('is counted by its logins, not under its base', async () => {
    expect((await roleOf('store_keeper')).logins).toBe(1);
    expect((await roleOf('technician')).logins).toBe(1);
  });
});

describe('a built-in role the admin changes', () => {
  const figures = '/api/v1/analytics/figures';

  it('takes analytics from the supervisor, and gives it back on reset', async () => {
    const supervisor = await t.signIn('supervisor');
    expect((await t.call('GET', figures, supervisor)).statusCode).not.toBe(403);
    const without = DEFAULT_GRANTS.supervisor.filter((key) => key !== 'analytics.view');
    const cut = await send({
      method: 'PUT',
      url: `${URL}/roles/supervisor`,
      token: admin,
      payload: { capabilities: without },
    });
    expect(cut.statusCode, cut.body).toBe(200);
    expect(cut.json()).toMatchObject({ key: 'supervisor', system: true, changed: true });
    expect((await t.call('GET', figures, supervisor)).statusCode).toBe(403);

    const reset = await send({
      method: 'POST',
      url: `${URL}/roles/supervisor/reset`,
      token: admin,
    });
    expect(reset.json()).toMatchObject({ changed: false, capabilities: DEFAULT_GRANTS.supervisor });
    expect((await t.call('GET', figures, supervisor)).statusCode).not.toBe(403);
  });

  it('keeps the DOMAIN §3 rule that a plant head starts and closes no ticket, until the admin says otherwise', async () => {
    const plantHead = await roleOf('plant_head');
    for (const key of [
      'tickets.work',
      'tickets.close_own',
      'tickets.close_any',
      'tickets.cancel_any',
    ])
      expect(plantHead.capabilities, key).not.toContain(key);
    expect(plantHead.capabilities).toContain('tickets.raise');
  });

  it('never lets the admin role lose the logins or the access map', async () => {
    for (const lost of ['people.manage', 'people.access_map']) {
      const res = await send({
        method: 'PUT',
        url: `${URL}/roles/admin`,
        token: admin,
        payload: { capabilities: DEFAULT_GRANTS.admin.filter((key) => key !== lost) },
      });
      expect(res.statusCode, lost).toBe(409);
    }
    expect((await roleOf('admin')).changed).toBe(false);
  });

  it('keeps its name', async () => {
    const res = await send({
      method: 'PUT',
      url: `${URL}/roles/head`,
      token: admin,
      payload: { name: 'Boss' },
    });
    expect(res.statusCode).toBe(422);
  });
});

describe('the change log', () => {
  it('names who changed which role, what was granted and what was removed, newest first', async () => {
    const res = await send({ method: 'GET', url: `${URL}/changes`, token: admin });
    expect(res.statusCode, res.body).toBe(200);
    const items = res.json().items as {
      action: string;
      roleKey: string;
      by: string;
      at: string;
      granted: string[];
      removed: string[];
    }[];
    expect(items.length).toBeGreaterThan(1);
    const times = items.map((item) => Date.parse(item.at));
    expect(times).toEqual([...times].sort((a, b) => b - a));
    expect(items.map((item) => item.by)).toEqual(items.map(() => 'Asha Admin'));
    const cut = items.find((i) => i.action === 'access_role.update' && i.roleKey === 'supervisor');
    expect(cut).toMatchObject({ removed: ['analytics.view'], granted: [] });
    const reset = items.find((i) => i.action === 'access_role.reset');
    expect(reset).toMatchObject({
      roleKey: 'supervisor',
      granted: ['analytics.view'],
      removed: [],
    });
    expect(
      items.some((i) => i.action === 'access_role.create' && i.roleKey === 'store_keeper'),
    ).toBe(true);
    expect(items.some((i) => i.action === 'access_role.delete' && i.roleKey === 'shift_lead')).toBe(
      true,
    );
  });
});

describe('viewing as a role', () => {
  it('answers the admin as that role would be answered, and changes nothing', async () => {
    const me = await send({
      method: 'GET',
      url: '/api/v1/auth/me',
      token: admin,
      viewAs: 'operator',
    });
    expect(me.json().user).toMatchObject({
      username: 'admin',
      role: 'operator',
      grants: DEFAULT_GRANTS.operator,
      viewingAs: 'operator',
    });
    const figures = await send({
      method: 'GET',
      url: '/api/v1/analytics/figures',
      token: admin,
      viewAs: 'operator',
    });
    expect(figures.statusCode).toBe(403);
    const made = await send({
      method: 'GET',
      url: '/api/v1/auth/me',
      token: admin,
      viewAs: 'store_keeper',
    });
    expect(made.json().user).toMatchObject({ role: 'technician', viewingAs: 'Store keeper' });
  });

  it('refuses every write while looking', async () => {
    const res = await send({
      method: 'POST',
      url: '/api/v1/tickets',
      token: admin,
      payload: TICKET,
      viewAs: 'technician',
    });
    expect(res.statusCode).toBe(403);
    expect(res.json().error.code).toBe('view_only');
  });

  it('is only for someone who may edit the access map, and only for a role that exists', async () => {
    const head = await t.signIn('head');
    const tried = await send({
      method: 'GET',
      url: '/api/v1/auth/me',
      token: head,
      viewAs: 'admin',
    });
    expect(tried.statusCode).toBe(403);
    const ghost = await send({
      method: 'GET',
      url: '/api/v1/auth/me',
      token: admin,
      viewAs: 'ghost',
    });
    expect(ghost.statusCode).toBe(404);
  });
});

describe('two plants', () => {
  it('share no role: the other plant sees only the built-in ones, and cannot name this plant’s role', async () => {
    const bAdmin = await t.signIn('b-admin', 'plant-two.localhost');
    const other: AccessMap = (
      await send({ method: 'GET', url: URL, token: bAdmin, host: 'plant-two.localhost' })
    ).json();
    expect(other.roles.every((role) => role.system && !role.changed)).toBe(true);
    const put = await send({
      method: 'PUT',
      url: `${URL}/roles/store_keeper`,
      token: bAdmin,
      host: 'plant-two.localhost',
      payload: { capabilities: [] },
    });
    expect(put.statusCode).toBe(404);
    const mine = await roleOf('store_keeper');
    const person = await t.db.admin.query(
      "INSERT INTO person (tenant_id, name, team) VALUES ($1, 'Other Plant', 'maintenance') RETURNING id",
      [B],
    );
    await expect(
      t.db.admin.query(
        "INSERT INTO login (tenant_id, person_id, username, password_hash, role, shared, access_role_id) VALUES ($1, $2, 'thief', 'x', 'technician', false, $3)",
        [B, person.rows[0].id, mine.id],
      ),
    ).rejects.toThrow();
    const rows = await t.db.admin.query('SELECT DISTINCT tenant_id FROM access_role');
    expect(rows.rows.map((row) => row.tenant_id)).toEqual([A]);
  });
});

describe('what the automated review found', () => {
  const login = (token: string, id: string, body: object) =>
    send({ method: 'PUT', url: `/api/v1/logins/${id}`, token, payload: body });
  const made = async (name: string, capabilities?: string[]) => {
    const res = await send({
      method: 'POST',
      url: `${URL}/roles`,
      token: admin,
      payload: { name, base: 'technician', ...(capabilities ? { capabilities } : {}) },
    });
    expect(res.statusCode, res.body).toBe(201);
    return res.json() as { id: string; key: string };
  };
  const firstTechnician = async () => {
    const all = (await send({ method: 'GET', url: '/api/v1/logins', token: admin })).json()
      .items as {
      id: string;
      role: string;
      shared: boolean;
      active: boolean;
    }[];
    return all.find((l) => l.role === 'technician' && !l.shared && l.active)!;
  };

  it('keeps a plant-made role when the Logins form sends back the same built-in role', async () => {
    const role = await made('Fitter crew');
    const target = await firstTechnician();
    expect((await login(admin, target.id, { accessRoleId: role.id })).statusCode).toBe(200);
    const again = await login(admin, target.id, { role: 'technician', cell: null });
    expect(again.statusCode, again.body).toBe(200);
    expect(again.json()).toMatchObject({ role: 'technician', accessRoleId: role.id });
    // naming another built-in role still takes it off
    const off = await login(admin, target.id, { role: 'supervisor' });
    expect(off.json()).toMatchObject({ role: 'supervisor', accessRoleId: null });
    expect((await login(admin, target.id, { role: 'technician' })).statusCode).toBe(200);
  });

  it('refuses a plant-made role named like a built-in one', async () => {
    for (const name of ['Supervisor', 'plant head', 'Plant-head!']) {
      const res = await send({
        method: 'POST',
        url: `${URL}/roles`,
        token: admin,
        payload: { name, base: 'technician' },
      });
      expect(res.statusCode, name).toBe(409);
    }
  });

  it('writes nothing when a built-in role is saved as it already is', async () => {
    const before = (await send({ method: 'GET', url: URL, token: admin })).json().roles as {
      key: string;
      changed: boolean;
      capabilities: string[];
    }[];
    const head = before.find((r) => r.key === 'plant_head')!;
    expect(head.changed).toBe(false);
    const res = await send({
      method: 'PUT',
      url: `${URL}/roles/plant_head`,
      token: admin,
      payload: { capabilities: head.capabilities },
    });
    expect(res.statusCode, res.body).toBe(200);
    expect(res.json().changed).toBe(false);
  });

  it('answers an empty view-as header as no header, and a malformed log cursor with 422', async () => {
    const plain = await send({
      method: 'GET',
      url: URL,
      token: admin,
      viewAs: '',
    });
    expect(plain.statusCode, plain.body).toBe(200);
    const cursor = Buffer.from('hello 2020|00000000-0000-4000-8000-000000000000').toString(
      'base64url',
    );
    const bad = await send({ method: 'GET', url: `${URL}/changes?cursor=${cursor}`, token: admin });
    expect(bad.statusCode, bad.body).toBe(422);
  });

  it('lets nobody give a role with more say over people than their own', async () => {
    // a role that may manage logins, and nothing else over people
    const role = await made('Login clerk', ['people.manage']);
    const all = (await send({ method: 'GET', url: '/api/v1/logins', token: admin })).json()
      .items as {
      id: string;
      username: string;
    }[];
    const clerk = all.find((l) => l.username === 'technician')!;
    expect((await login(admin, clerk.id, { accessRoleId: role.id })).statusCode).toBe(200);
    const token = await t.signIn('technician');
    const self = await login(token, clerk.id, { role: 'admin' });
    expect(self.statusCode, self.body).toBe(403);
    // what it may give: a role with no more say over people than its own
    const other = all.find((l) => l.username === 'supervisor')!;
    const fine = await login(token, other.id, { cell: null });
    expect(fine.statusCode, fine.body).not.toBe(403);
    expect((await login(admin, clerk.id, { role: 'technician' })).statusCode).toBe(200);
  });
});
