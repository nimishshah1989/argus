import { randomUUID } from 'node:crypto';
import { hash } from '@node-rs/argon2';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildApp } from '../src/app.js';
import { startTestDb, type TestDb } from './harness.js';

/**
 * Edit a breakdown's report (Bhaven's review row 56, ADR 0214): the admin changes the form's fields and names; a name
 * taken off stays in the table but is no longer read; everyone else is refused; the audit trail keeps old and new.
 */
const TENANT = randomUUID();
const PASSWORD = 'correct-horse-battery';
const ROLES = ['operator', 'technician', 'supervisor', 'head', 'admin'] as const;

let db: TestDb;
let app: Awaited<ReturnType<typeof buildApp>>;
const token = new Map<string, string>();
const person = new Map<string, string>();
const machines: string[] = [];
let nextMachine = 0;
let keys = 0;

type Res = Awaited<ReturnType<typeof app.inject>>;
const call = (
  method: 'POST' | 'GET' | 'PUT',
  url: string,
  who: string,
  payload?: object,
): Promise<Res> => {
  keys += 1;
  return app.inject({
    method,
    url,
    headers: {
      host: 'cosmos.localhost',
      authorization: `Bearer ${token.get(who)}`,
      ...(method === 'GET'
        ? {}
        : { 'content-type': 'application/json', 'idempotency-key': `edit-${keys}` }),
    },
    ...(payload ? { payload } : {}),
  });
};
const edit = (id: string, who: string, body: object): Promise<Res> =>
  call('PUT', `/api/v1/tickets/${id}/report`, who, body);
const detail = async (id: string) => (await call('GET', `/api/v1/tickets/${id}`, 'admin')).json();

/** A breakdown closed with a report by tech-a, with tech-b supporting. */
async function closedWithReport(): Promise<string> {
  const machineId = machines[nextMachine++];
  const raised = await call('POST', '/api/v1/tickets', 'tech-a', {
    machineId,
    problem: 'Spindle alarm',
  });
  expect(raised.statusCode).toBe(201);
  const id = raised.json().ticket.id as string;
  expect(
    (
      await call('POST', `/api/v1/tickets/${id}/start`, 'tech-a', {
        personId: person.get('tech-a'),
      })
    ).statusCode,
  ).toBe(200);
  const closed = await call('POST', `/api/v1/tickets/${id}/close`, 'tech-a', {
    personId: person.get('tech-a'),
    kind: 'report',
    report: {
      correctiveAction: 'Changed the fuse',
      failureComponent: 'E',
      doneByPersonIds: [person.get('tech-a')],
      supportedByPersonIds: [person.get('tech-b')],
    },
  });
  expect(closed.statusCode).toBe(200);
  return id;
}

beforeAll(async () => {
  db = await startTestDb();
  await db.admin.query("INSERT INTO tenant (id, slug, name) VALUES ($1, 'cosmos', 'Cosmos')", [
    TENANT,
  ]);
  const segment = randomUUID();
  await db.admin.query(
    "INSERT INTO segment (id, tenant_id, code, name, sort) VALUES ($1, $2, 'CNC', 'CNC', 0)",
    [segment, TENANT],
  );
  for (let i = 0; i < 12; i += 1) {
    const id = randomUUID();
    machines.push(id);
    await db.admin.query(
      "INSERT INTO machine (id, tenant_id, code, segment_id, category, cell, criticality) VALUES ($1, $2, $3, $4, 'VMC', 'C', 'A')",
      [id, TENANT, `M-${i}`, segment],
    );
  }
  await db.admin.query(
    `INSERT INTO list_item (tenant_id, list, code, label, aliases) VALUES
       ($1, 'failure_code', 'E', 'Electronics/Electrical', ARRAY['ele']),
       ($1, 'failure_code', 'M', 'Mechanical', '{}')`,
    [TENANT],
  );
  await db.admin.query(
    "INSERT INTO ref_counter (tenant_id, prefix, next_value) VALUES ($1, 'BD', 1)",
    [TENANT],
  );
  const passwordHash = await hash(PASSWORD, {
    algorithm: 2,
    memoryCost: 19456,
    timeCost: 2,
    parallelism: 1,
  });
  const users = [...ROLES.map(String), 'tech-a', 'tech-b', 'tech-c'];
  for (const name of users) {
    const id = randomUUID();
    person.set(name, id);
    await db.admin.query(
      "INSERT INTO person (id, tenant_id, name, team, title) VALUES ($1, $2, $3, 'maintenance', 'Technician')",
      [id, TENANT, name],
    );
    const role = (ROLES as readonly string[]).includes(name) ? name : 'technician';
    await db.admin.query(
      'INSERT INTO login (tenant_id, person_id, username, password_hash, role, shared) VALUES ($1, $2, $3, $4, $5, false)',
      [TENANT, id, name, passwordHash, role],
    );
  }
  app = await buildApp({ pool: db.app, logger: false, rateLimitMax: 100000 });
  for (const name of users) {
    const res = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/login',
      headers: { host: 'cosmos.localhost', 'content-type': 'application/json' },
      payload: { username: name, password: PASSWORD },
    });
    token.set(name, res.json().token as string);
  }
}, 240_000);

afterAll(async () => {
  await app.close();
  await db.stop();
});

describe('PUT /tickets/:id/report', () => {
  it('is for the admin only', async () => {
    const id = await closedWithReport();
    for (const role of ROLES) {
      const res = await edit(id, role, { report: { observedBy: `Seen by ${role}` } });
      expect(`${role} ${res.statusCode}`).toBe(`${role} ${role === 'admin' ? 200 : 403}`);
    }
  });

  it('sets the fields it names, leaves the rest, and the code is the failure code too', async () => {
    const id = await closedWithReport();
    const res = await edit(id, 'admin', {
      reason: 'Wrong shift on the paper form',
      report: {
        shiftCode: '2',
        problem: 'Spindle alarm 2012',
        observedBy: 'Operator on line',
        downtimeMin: 95,
        repairMin: 60,
        breakdownCategory: 'M',
        maintCode: 'M',
        spareUsed: '',
      },
    });
    expect(res.statusCode).toBe(200);
    expect(res.json().ticket.id).toBe(id);
    const report = (await detail(id)).report;
    expect(report).toMatchObject({
      shiftCode: '2',
      problem: 'Spindle alarm 2012',
      observedBy: 'Operator on line',
      correctiveAction: 'Changed the fuse',
      downtimeMin: 95,
      repairMin: 60,
      breakdownCategory: 'M',
      maintCode: 'M',
      failureComponent: 'M',
      spareUsed: null,
    });
  });

  it('changes the names: a name taken off is kept in the table but not read back', async () => {
    const id = await closedWithReport();
    const res = await edit(id, 'admin', {
      report: {
        doneByPersonIds: [person.get('tech-c')],
        supportedByPersonIds: [person.get('tech-a'), person.get('tech-b')],
      },
    });
    expect(res.statusCode).toBe(200);
    const people = (await detail(id)).report.people as { personId: string; role: string }[];
    const named = (role: string) =>
      people
        .filter((p) => p.role === role)
        .map((p) => p.personId)
        .sort();
    expect(named('done')).toEqual([person.get('tech-c')]);
    expect(named('supported')).toEqual([person.get('tech-a'), person.get('tech-b')].sort());
    const kept = await db.admin.query(
      `SELECT count(*)::int AS n FROM breakdown_report_person p JOIN breakdown_report r ON r.id = p.report_id
        WHERE r.ticket_id = $1 AND p.removed_at IS NOT NULL`,
      [id],
    );
    expect(kept.rows[0].n).toBe(1);

    // Putting tech-a back as done by reuses the old row rather than adding one.
    await edit(id, 'admin', { report: { doneByPersonIds: [person.get('tech-a')] } });
    const rows = await db.admin.query(
      `SELECT p.role, p.removed_at IS NULL AS on_report FROM breakdown_report_person p
         JOIN breakdown_report r ON r.id = p.report_id WHERE r.ticket_id = $1 AND p.person_id = $2`,
      [id, person.get('tech-a')],
    );
    expect(rows.rows.filter((r) => r.role === 'done')).toEqual([{ role: 'done', on_report: true }]);
  });

  it('keeps old and new values with the reason in the audit trail', async () => {
    const id = await closedWithReport();
    await edit(id, 'admin', {
      report: { downtimeMin: 40, doneByPersonIds: [person.get('tech-b')] },
    });
    const rows = (
      await db.admin.query(
        "SELECT before, after FROM audit_log WHERE entity_id = $1 AND action = 'ticket.report_edit'",
        [id],
      )
    ).rows;
    expect(rows).toHaveLength(1);
    expect(rows[0].before).toMatchObject({ doneBy: [person.get('tech-a')] });
    expect(rows[0].after).toMatchObject({
      downtimeMin: 40,
      doneBy: [person.get('tech-b')],
      reason: 'Edited from the breakdown form',
    });
  });

  it('refuses an unknown code, an unknown person, a ticket with no report, and an unknown field', async () => {
    const id = await closedWithReport();
    const code = await edit(id, 'admin', { report: { maintCode: 'NOT-A-CODE' } });
    expect(code.statusCode).toBe(422);
    const who = await edit(id, 'admin', { report: { doneByPersonIds: [randomUUID()] } });
    expect(who.statusCode).toBe(404);
    expect((await detail(id)).report.maintCode).toBe('E');

    const open = await call('POST', '/api/v1/tickets', 'tech-a', {
      machineId: machines[nextMachine++],
      problem: 'Coolant leak',
    });
    expect((await edit(open.json().ticket.id, 'admin', { report: {} })).statusCode).toBe(404);
    expect((await edit(randomUUID(), 'admin', { report: {} })).statusCode).toBe(404);
    expect((await edit('BD-1', 'admin', { report: {} })).statusCode).toBe(404);
    expect((await edit(id, 'admin', { report: { machineId: randomUUID() } })).statusCode).toBe(422);
  });
});
