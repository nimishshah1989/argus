import { hash } from '@node-rs/argon2';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { DEFAULT_DASHBOARDS, MIN_SIZE, type WidgetKind } from '@uptimo/domain/widgets';
import { dashboardSchema, dashboardsReplySchema, type DashboardItem } from '@uptimo/shared';
import { buildApp } from '../src/app.js';
import { startTestDb, type TestDb } from './harness.js';

/**
 * Dashboards end to end (ADR 0120, ADR 0121): a personal dashboard saved and read back identically, the role default
 * from code and from an admin's save, a share that is live and read-only, and the one rule that matters most: a
 * reader gets only the cards their own role may see, whoever owns the dashboard.
 */
type App = Awaited<ReturnType<typeof buildApp>>;

const PASSWORD = 'correct-horse-battery';
const uuid = (tenant: number, n: number) =>
  `${tenant}0000000-0000-0000-0000-${String(n).padStart(12, '0')}`;
const PLANT = uuid(1, 1);
const PLANT_B = uuid(2, 1);
const ROLES = [
  'operator',
  'technician',
  'supervisor',
  'head',
  'plant_head',
  'admin',
  'board',
] as const;
const HOSTS: Record<string, string> = { bob: 'plant-two' };

let db: TestDb;
let app: App;
const tokens: Record<string, string> = {};

function call(
  method: 'GET' | 'POST' | 'PUT' | 'DELETE',
  url: string,
  who: string,
  payload?: object,
) {
  return app.inject({
    method,
    url,
    headers: {
      host: `${HOSTS[who] ?? 'cosmos'}.localhost`,
      authorization: `Bearer ${tokens[who]}`,
      ...(payload ? { 'content-type': 'application/json' } : {}),
    },
    ...(payload ? { payload } : {}),
  });
}

async function login(username: string, host: string): Promise<string> {
  const res = await app.inject({
    method: 'POST',
    url: '/api/v1/auth/login',
    headers: { host, 'content-type': 'application/json' },
    payload: { username, password: PASSWORD },
  });
  expect(res.statusCode, res.body).toBe(200);
  return res.json().token as string;
}

const card = (
  widget: string,
  shape: WidgetKind,
  x: number,
  more: Partial<DashboardItem> = {},
): DashboardItem => ({ widget, shape, scope: {}, ...MIN_SIZE[shape], x, y: 0, ...more });

/** A head's dashboard: a money card, two plain figures with their own filters, an insight and a live number. */
const HEADS: DashboardItem[] = [
  card('figure.money-matters', 'number', 0, { scope: { measure: 2 } }),
  card('figure.dashboard.fleet-availability', 'number', 3, { scope: { years: '2024-2026' } }),
  card('figure.a3-mttr-mtbf', 'ranked', 0, { y: 1, scope: { table: 1, column: 4, rows: 5 } }),
  card('insight.first-fix', 'finding', 4, { y: 1 }),
  card('live.still-open', 'number', 6),
];

const list = async (who: string) => {
  const res = await call('GET', '/api/v1/dashboards', who);
  expect(res.statusCode, res.body).toBe(200);
  return dashboardsReplySchema.parse(res.json());
};

beforeAll(async () => {
  db = await startTestDb();
  const passwordHash = await hash(PASSWORD, {
    algorithm: 2,
    memoryCost: 19456,
    timeCost: 2,
    parallelism: 1,
  });
  const { admin } = db;
  await admin.query(
    "INSERT INTO tenant (id, slug, name, time_zone) VALUES ($1, 'cosmos', 'Cosmos', 'Asia/Kolkata'), ($2, 'plant-two', 'Plant Two', 'Asia/Kolkata')",
    [PLANT, PLANT_B],
  );
  const people: Array<[string, string, string, string, string]> = [
    ...ROLES.map((role, i): [string, string, string, string, string] => [
      uuid(1, 20 + i),
      PLANT,
      `Person ${role}`,
      role,
      role,
    ]),
    [uuid(1, 40), PLANT, 'Second Head', 'head2', 'head'],
    [uuid(2, 20), PLANT_B, 'Bob', 'bob', 'admin'],
  ];
  for (const [id, tenantId, name, username, role] of people) {
    await admin.query(
      "INSERT INTO person (id, tenant_id, name, team) VALUES ($1, $2, $3, 'maintenance')",
      [id, tenantId, name],
    );
    await admin.query(
      'INSERT INTO login (tenant_id, person_id, username, password_hash, role, shared) VALUES ($1, $2, $3, $4, $5, false)',
      [tenantId, id, username, passwordHash, role],
    );
  }
  app = await buildApp({ pool: db.app, logger: false, rateLimitMax: 100000 });
  for (const [, , , username] of people)
    tokens[username] = await login(username, `${HOSTS[username] ?? 'cosmos'}.localhost`);
}, 240_000);

afterAll(async () => {
  await app?.close();
  await db?.stop();
});

describe('role defaults from code', () => {
  it.each(['technician', 'supervisor', 'head', 'plant_head', 'admin', 'board'] as const)(
    '%s opens to the dashboard made for it, every card visible',
    async (role) => {
      const mine = await list(role);
      expect(mine.role).toBe(role);
      expect(mine.roleDefault).toMatchObject({
        id: null,
        source: 'code',
        owner: 'role',
        ownerRole: role,
        omitted: 0,
        editable: role === 'admin',
      });
      expect(mine.roleDefault?.items).toEqual(DEFAULT_DASHBOARDS[role]);
      expect(mine.mine).toEqual([]);
    },
  );

  it('gives the operator no dashboard', async () => {
    const mine = await list('operator');
    expect(mine.roleDefault).toBeNull();
    expect(mine.mine).toEqual([]);
    expect(mine.shared).toEqual([]);
  });

  it('needs a sign-in', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/api/v1/dashboards',
      headers: { host: 'cosmos.localhost' },
    });
    expect(res.statusCode).toBe(401);
  });
});

describe('a personal dashboard', () => {
  let id = '';

  it('is saved and read back identically', async () => {
    const made = await call('POST', '/api/v1/dashboards', 'head', {
      name: 'My week',
      items: HEADS,
    });
    expect(made.statusCode, made.body).toBe(200);
    const saved = dashboardSchema.parse(made.json());
    id = saved.id ?? '';
    expect(saved).toMatchObject({
      name: 'My week',
      owner: 'me',
      ownerRole: null,
      items: HEADS,
      omitted: 0,
      isDefault: true,
      sharedWith: [],
      editable: true,
      source: 'saved',
    });
    // A fresh read, twice: the same cards, in the same order, with the same filters and places.
    for (let round = 0; round < 2; round += 1) {
      const again = (await list('head')).mine;
      expect(again).toHaveLength(1);
      expect(again[0]).toEqual(saved);
      expect(again[0]?.items).toEqual(HEADS);
    }
    // And what the database holds is what was sent.
    const stored = await db.admin.query('SELECT items FROM dashboard WHERE id = $1', [id]);
    expect(stored.rows[0].items).toEqual(HEADS);
  });

  it('keeps a change of cards, name and order exactly', async () => {
    const moved = [HEADS[4]!, HEADS[2]!, { ...HEADS[1]!, w: 6, h: 2, x: 6, y: 3 }];
    const res = await call('PUT', `/api/v1/dashboards/${id}`, 'head', {
      name: 'My week, tidied',
      items: moved,
    });
    expect(res.statusCode, res.body).toBe(200);
    const mine = (await list('head')).mine[0];
    expect(mine?.name).toBe('My week, tidied');
    expect(mine?.items).toEqual(moved);
    const back = await call('PUT', `/api/v1/dashboards/${id}`, 'head', {
      name: 'My week',
      items: HEADS,
    });
    expect(dashboardSchema.parse(back.json()).items).toEqual(HEADS);
  });

  it('refuses a card the writer may not see, a shape the widget has not, and a filter it does not take', async () => {
    const tries: Array<[string, DashboardItem, string]> = [
      ['supervisor', card('figure.money-matters', 'number', 0), 'This role may not see this card'],
      ['technician', card('figure.dashboard.total-breakdowns', 'number', 0), 'may not see'],
      ['head', card('figure.not-a-widget', 'number', 0), 'not in the catalogue'],
      ['head', card('figure.dashboard.total-machines', 'table', 0), 'cannot be drawn'],
      ['head', { ...card('figure.registers', 'table', 0), w: 2 }, 'too small'],
      ['head', card('figure.registers', 'number', 10), 'does not fit'],
      ['head', card('live.tickets', 'number', 0, { scope: { years: '2026' } }), 'filter'],
    ];
    for (const [who, item, message] of tries) {
      const res = await call('POST', '/api/v1/dashboards', who, { name: 'Try', items: [item] });
      expect(res.statusCode, `${who} ${item.widget} ${res.body}`).toBe(422);
      expect(res.json().error).toMatchObject({ code: 'validation', field: 'items.0' });
      expect(res.json().error.message).toContain(message);
    }
    expect((await list('supervisor')).mine).toEqual([]);
    expect((await list('technician')).mine).toEqual([]);
  });

  it('refuses an unnamed dashboard, a body with a stray key and more than 24 cards', async () => {
    const many = Array.from({ length: 25 }, (_, n) => card('live.tickets', 'number', 0, { y: n }));
    for (const body of [
      { name: '  ', items: [] },
      { name: 'Stray', items: [], owner: 'admin' },
      { name: 'Many', items: many },
    ]) {
      const res = await call('POST', '/api/v1/dashboards', 'head', body);
      expect(res.statusCode, res.body).toBe(422);
    }
  });

  it("is not another person's to read, change, reset or delete, in the plant or outside it", async () => {
    for (const who of ['head2', 'admin', 'bob']) {
      expect((await list(who)).mine).toEqual([]);
      expect((await list(who)).shared).toEqual([]);
      const tries = [
        call('PUT', `/api/v1/dashboards/${id}`, who, { name: 'Taken' }),
        call('POST', `/api/v1/dashboards/${id}/reset`, who),
        call('DELETE', `/api/v1/dashboards/${id}`, who),
      ];
      for (const res of await Promise.all(tries)) expect(res.statusCode, who).toBe(404);
    }
    expect((await list('head')).mine[0]).toMatchObject({ name: 'My week', items: HEADS });
  });

  it('opens one dashboard first, and only one', async () => {
    const second = await call('POST', '/api/v1/dashboards', 'head', {
      name: 'Month end',
      items: [HEADS[1]],
    });
    const other = dashboardSchema.parse(second.json());
    expect(other.isDefault).toBe(false);
    const promoted = await call('PUT', `/api/v1/dashboards/${other.id}`, 'head', {
      isDefault: true,
    });
    expect(promoted.statusCode, promoted.body).toBe(200);
    const mine = (await list('head')).mine;
    expect(mine.map((each) => [each.name, each.isDefault])).toEqual([
      ['My week', false],
      ['Month end', true],
    ]);
    const gone = await call('DELETE', `/api/v1/dashboards/${other.id}`, 'head');
    expect(gone.json()).toEqual({ ok: true });
    await call('PUT', `/api/v1/dashboards/${id}`, 'head', { isDefault: true });
    expect((await list('head')).mine).toHaveLength(1);
  });

  it('stops at twelve for one person', async () => {
    for (let n = 0; n < 12; n += 1) {
      const res = await call('POST', '/api/v1/dashboards', 'head2', {
        name: `View ${n}`,
        items: [],
      });
      expect(res.statusCode, res.body).toBe(200);
    }
    const over = await call('POST', '/api/v1/dashboards', 'head2', { name: 'One more', items: [] });
    expect(over.statusCode).toBe(409);
    for (const each of (await list('head2')).mine)
      await call('DELETE', `/api/v1/dashboards/${each.id}`, 'head2');
    expect((await list('head2')).mine).toEqual([]);
  });

  describe('shared with roles', () => {
    it('is opened read-only by the roles it names, each seeing only the cards their role may', async () => {
      const shared = await call('PUT', `/api/v1/dashboards/${id}`, 'head', {
        sharedWith: ['supervisor', 'plant_head', 'technician'],
      });
      expect(shared.statusCode, shared.body).toBe(200);
      expect(dashboardSchema.parse(shared.json()).sharedWith).toEqual([
        'supervisor',
        'plant_head',
        'technician',
      ]);

      // The plant head may see everything a head put on it.
      const plantHead = (await list('plant_head')).shared;
      expect(plantHead).toHaveLength(1);
      expect(plantHead[0]).toMatchObject({
        id,
        name: 'My week',
        owner: 'shared',
        ownerName: 'Person head',
        items: HEADS,
        omitted: 0,
        editable: false,
        sharedWith: [],
      });

      // A supervisor reads no rupees: the money card is left out and counted, the rest is untouched.
      const supervisor = (await list('supervisor')).shared[0];
      expect(supervisor?.items).toEqual(HEADS.slice(1));
      expect(supervisor?.items.some((item) => item.widget === 'figure.money-matters')).toBe(false);
      expect(supervisor?.omitted).toBe(1);
      expect(JSON.stringify(supervisor)).not.toContain('money');

      // A technician reads no figures at all: only the live number is left.
      const technician = (await list('technician')).shared[0];
      expect(technician?.items).toEqual([HEADS[4]]);
      expect(technician?.omitted).toBe(4);

      // Nobody outside the list gets it.
      for (const who of ['admin', 'board', 'operator', 'head2', 'bob'])
        expect((await list(who)).shared, who).toEqual([]);
    });

    it('cannot be changed, reset or deleted by a reader', async () => {
      for (const res of await Promise.all([
        call('PUT', `/api/v1/dashboards/${id}`, 'plant_head', { items: [] }),
        call('PUT', `/api/v1/dashboards/${id}`, 'supervisor', { sharedWith: ['admin'] }),
        call('POST', `/api/v1/dashboards/${id}/reset`, 'supervisor'),
        call('DELETE', `/api/v1/dashboards/${id}`, 'plant_head'),
      ]))
        expect(res.statusCode).toBe(404);
      expect((await list('head')).mine[0]?.items).toEqual(HEADS);
    });

    it('is live: the readers see the owner’s next change, and lose it when unshared', async () => {
      const next = [HEADS[0]!, HEADS[4]!];
      await call('PUT', `/api/v1/dashboards/${id}`, 'head', { items: next });
      expect((await list('plant_head')).shared[0]?.items).toEqual(next);
      expect((await list('supervisor')).shared[0]).toMatchObject({ items: [HEADS[4]], omitted: 1 });
      const audit = await db.admin.query(
        "SELECT after FROM audit_log WHERE action = 'dashboard.share' AND entity_id = $1",
        [id],
      );
      expect(audit.rows).toHaveLength(1);
      await call('PUT', `/api/v1/dashboards/${id}`, 'head', { sharedWith: [], items: HEADS });
      for (const who of ['plant_head', 'supervisor', 'technician'])
        expect((await list(who)).shared).toEqual([]);
    });

    it('refuses a role named twice or a word that is no role', async () => {
      for (const sharedWith of [['supervisor', 'supervisor'], ['everyone']]) {
        const res = await call('PUT', `/api/v1/dashboards/${id}`, 'head', { sharedWith });
        expect(res.statusCode).toBe(422);
      }
    });
  });

  it('resets to what its role opens to in this plant', async () => {
    const res = await call('POST', `/api/v1/dashboards/${id}/reset`, 'head');
    expect(res.statusCode, res.body).toBe(200);
    expect(dashboardSchema.parse(res.json())).toMatchObject({
      name: 'My week',
      items: DEFAULT_DASHBOARDS.head,
      isDefault: true,
    });
  });
});

describe("a role's dashboard, set by the admin", () => {
  const SUPERVISORS: DashboardItem[] = [
    card('live.still-open', 'number', 0),
    card('figure.dashboard.fleet-availability', 'number', 3),
  ];

  it('is the admin’s alone to list and set', async () => {
    for (const who of ['head', 'plant_head', 'supervisor', 'technician', 'operator', 'board']) {
      for (const res of await Promise.all([
        call('GET', '/api/v1/dashboards/roles', who),
        call('PUT', '/api/v1/dashboards/roles/supervisor', who, { items: SUPERVISORS }),
        call('DELETE', '/api/v1/dashboards/roles/supervisor', who),
      ]))
        expect(res.statusCode, who).toBe(403);
    }
    const roles = await call('GET', '/api/v1/dashboards/roles', 'admin');
    expect(roles.statusCode, roles.body).toBe(200);
    expect(roles.json().roles.map((each: { ownerRole: string }) => each.ownerRole)).toEqual([
      'technician',
      'board',
      'supervisor',
      'head',
      'plant_head',
      'admin',
    ]);
    expect(roles.json().roles.every((each: { source: string }) => each.source === 'code')).toBe(
      true,
    );
  });

  it('replaces the default in code for that role in this plant only, and goes back', async () => {
    const set = await call('PUT', '/api/v1/dashboards/roles/supervisor', 'admin', {
      items: SUPERVISORS,
    });
    expect(set.statusCode, set.body).toBe(200);
    expect(dashboardSchema.parse(set.json())).toMatchObject({
      owner: 'role',
      ownerRole: 'supervisor',
      items: SUPERVISORS,
      source: 'saved',
      editable: true,
    });
    expect((await list('supervisor')).roleDefault).toMatchObject({
      items: SUPERVISORS,
      source: 'saved',
      editable: false,
      omitted: 0,
    });
    expect((await list('head')).roleDefault?.items).toEqual(DEFAULT_DASHBOARDS.head);
    // The other plant still has the default in code.
    expect((await list('bob')).roleDefault).toMatchObject({ source: 'code' });
    // Saving again replaces the one row; it never makes a second.
    await call('PUT', '/api/v1/dashboards/roles/supervisor', 'admin', {
      items: [SUPERVISORS[0]],
    });
    const rows = await db.admin.query(
      "SELECT count(*)::int AS n FROM dashboard WHERE owner_role = 'supervisor'",
    );
    expect(rows.rows[0].n).toBe(1);
    expect((await list('supervisor')).roleDefault?.items).toEqual([SUPERVISORS[0]]);

    const back = await call('DELETE', '/api/v1/dashboards/roles/supervisor', 'admin');
    expect(dashboardSchema.parse(back.json())).toMatchObject({ id: null, source: 'code' });
    expect((await list('supervisor')).roleDefault?.items).toEqual(DEFAULT_DASHBOARDS.supervisor);
    const audit = await db.admin.query(
      "SELECT action FROM audit_log WHERE action LIKE 'dashboard.role-%' ORDER BY at",
    );
    expect(audit.rows.map((row) => row.action)).toEqual([
      'dashboard.role-set',
      'dashboard.role-set',
      'dashboard.role-reset',
    ]);
  });

  it('refuses a card the role itself may not see, a role with no dashboard and a word that is no role', async () => {
    const money = await call('PUT', '/api/v1/dashboards/roles/supervisor', 'admin', {
      items: [card('figure.money-matters', 'number', 0)],
    });
    expect(money.statusCode).toBe(422);
    expect(money.json().error.field).toBe('items.0');
    const figures = await call('PUT', '/api/v1/dashboards/roles/technician', 'admin', {
      items: [card('figure.dashboard.total-breakdowns', 'number', 0)],
    });
    expect(figures.statusCode).toBe(422);
    const operator = await call('PUT', '/api/v1/dashboards/roles/operator', 'admin', { items: [] });
    expect(operator.statusCode).toBe(422);
    const nobody = await call('PUT', '/api/v1/dashboards/roles/janitor', 'admin', { items: [] });
    expect(nobody.statusCode).toBe(404);
  });
});

describe('the database itself', () => {
  it('keeps shares to real roles and to personal dashboards', async () => {
    const insert = (columns: string, values: string) =>
      db.admin.query(
        `INSERT INTO dashboard (tenant_id, name, ${columns}) VALUES ($1, 'Raw', ${values})`,
        [PLANT],
      );
    await expect(insert('owner_role, shared_with', "'head', '{supervisor}'")).rejects.toThrow(
      /dashboard_share_is_personal/,
    );
    await expect(
      insert('owner_person_id, shared_with', `'${uuid(1, 23)}', '{janitor}'`),
    ).rejects.toThrow(/dashboard_shared_with_check/);
  });
});
