// ADR 0330: a close report stores the part and fault codes the app is sure of, marked as read by the app, beside the
// words it read them from. Old reports get them from `pnpm codes:read`: a dry run counts and writes nothing, an apply
// writes, a second apply writes nothing, and a report a person coded is never touched. When the words change, a
// reading the app made goes away; a person's codes stay. The reader never writes a cause. Every sentence is invented.
import { hash } from '@node-rs/argon2';
import type { Pool } from 'pg';
import { withTenant } from '@uptimo/db';
import { FAULT_READER_VERSION } from '@uptimo/domain/fault-codes';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildApp } from '../src/app.js';
import { faultRereadLines, rereadFaultCodes } from '../src/modules/tickets/index.js';
import { parseArgs } from '../../../tools/codes-read.js';
import { startTestDb, type TestDb } from './harness.js';

const PLANT = '43000000-0000-0000-0000-000000000001';
const OTHER = '43000000-0000-0000-0000-000000000002';
const ASHA = '43000000-0000-0000-0000-000000000009';
const PASSWORD = 'correct-horse-battery';
const HOST = 'cosmos.localhost';
const machineOf = (tenant: string, n: number): string =>
  `43${tenant.slice(-1)}00000-0000-0000-0001-${String(n).padStart(12, '0')}`;

type App = Awaited<ReturnType<typeof buildApp>>;
let db: TestDb;
let admin: Pool;
let app: App;
let token = '';
let keyCounter = 0;

function post(url: string, payload: unknown) {
  keyCounter += 1;
  return app.inject({
    method: 'POST',
    url,
    headers: {
      host: HOST,
      'content-type': 'application/json',
      authorization: `Bearer ${token}`,
      'idempotency-key': `codes-${keyCounter}`,
    },
    payload: payload as object,
  });
}

async function plant(id: string, slug: string, machines: number): Promise<void> {
  await admin.query('INSERT INTO tenant (id, slug, name) VALUES ($1, $2, $2)', [id, slug]);
  const segment = machineOf(id, 0);
  await admin.query(
    "INSERT INTO segment (id, tenant_id, code, name, sort) VALUES ($1, $2, 'CNC', 'CNC', 0)",
    [segment, id],
  );
  for (let n = 1; n <= machines; n += 1) {
    await admin.query(
      "INSERT INTO machine (id, tenant_id, code, segment_id, category, cell, criticality) VALUES ($1, $2, $3, $4, 'VMC', 'Cell-1', 'B')",
      [machineOf(id, n), id, `VC-${n}`, segment],
    );
  }
}

const codesOf = async (where: string, value: string) =>
  (
    await admin.query(
      `SELECT code_system, code_part, code_fault, code_cause, code_action, code_source, code_read_version
         FROM breakdown_report WHERE ${where} = $1`,
      [value],
    )
  ).rows[0];

async function history(tenant: string, machine: number, problem: string, action: string) {
  const row = await admin.query(
    `INSERT INTO breakdown_report (tenant_id, machine_id, date, shift_code, problem, corrective_action)
     VALUES ($1, $2, '2026-10-01', 'A', $3, $4) RETURNING id`,
    [tenant, machineOf(tenant, machine), problem, action],
  );
  return row.rows[0].id as string;
}

const reread = (tenant: string, apply: boolean) =>
  withTenant(db.app, tenant, (client) => rereadFaultCodes(client, tenant, { apply }));

beforeAll(async () => {
  db = await startTestDb();
  admin = db.admin;
  await plant(PLANT, 'cosmos', 3);
  await plant(OTHER, 'other', 1);
  const passwordHash = await hash(PASSWORD, {
    algorithm: 2,
    memoryCost: 19456,
    timeCost: 2,
    parallelism: 1,
  });
  await admin.query(
    "INSERT INTO person (id, tenant_id, name, team, title) VALUES ($1, $2, 'Asha', 'maintenance', 'Technician')",
    [ASHA, PLANT],
  );
  await admin.query(
    "INSERT INTO login (tenant_id, person_id, username, password_hash, role, shared) VALUES ($1, $2, 'asha', $3, 'technician', false)",
    [PLANT, ASHA, passwordHash],
  );
  await admin.query(
    "INSERT INTO list_item (tenant_id, list, code, label) VALUES ($1, 'failure_code', 'M', 'Mechanical')",
    [PLANT],
  );
  app = await buildApp({ pool: db.app, logger: false, rateLimitMax: 100000 });
  const res = await app.inject({
    method: 'POST',
    url: '/api/v1/auth/login',
    headers: { host: HOST, 'content-type': 'application/json' },
    payload: { username: 'asha', password: PASSWORD },
  });
  token = res.json().token as string;
}, 180_000);

afterAll(async () => {
  await app.close();
  await db.stop();
});

describe('a close report', () => {
  it('stores the codes the app is sure of, marked as read, and leaves the words as written', async () => {
    const raised = await post('/api/v1/tickets', {
      machineId: machineOf(PLANT, 1),
      problem: 'Coolent lekage',
      startNow: true,
    });
    expect(raised.statusCode, raised.body).toBe(201);
    const id = raised.json().ticket.id as string;
    const closed = await post(`/api/v1/tickets/${id}/close`, {
      personId: ASHA,
      kind: 'report',
      report: {
        problem: 'Coolent lekage',
        correctiveAction: 'Changed the coolant pipe',
        failureComponent: 'M',
      },
    });
    expect(closed.statusCode, closed.body).toBe(200);
    expect(await codesOf('ticket_id', id)).toEqual({
      code_system: 'COO',
      code_part: 'PIPE',
      code_fault: 'LEAK',
      code_cause: null,
      code_action: 'REPLACE',
      code_source: 'read',
      code_read_version: FAULT_READER_VERSION,
    });
    const suggested = await admin.query(
      'SELECT code_suggested FROM breakdown_report WHERE ticket_id = $1',
      [id],
    );
    expect(suggested.rows[0].code_suggested).toBeNull();
    const words = await admin.query(
      'SELECT problem, corrective_action FROM breakdown_report WHERE ticket_id = $1',
      [id],
    );
    expect(words.rows[0]).toEqual({
      problem: 'Coolent lekage',
      corrective_action: 'Changed the coolant pipe',
    });
  });
});

describe("a person's codes at close-out", () => {
  async function closeWith(machine: number, codes: Record<string, string>) {
    const raised = await post('/api/v1/tickets', {
      machineId: machineOf(PLANT, machine),
      problem: 'Machine stopped',
      startNow: true,
    });
    expect(raised.statusCode, raised.body).toBe(201);
    const id = raised.json().ticket.id as string;
    const closed = await post(`/api/v1/tickets/${id}/close`, {
      personId: ASHA,
      kind: 'report',
      report: {
        problem: 'Machine stopped',
        correctiveAction: 'Fixed',
        failureComponent: 'M',
        codes,
      },
    });
    return { id, closed };
  }

  it("stores what the person picked, the cause included, as the person's", async () => {
    const { id, closed } = await closeWith(2, {
      system: 'ATC',
      part: 'SENSOR',
      fault: 'POS',
      cause: 'SETTING',
      action: 'ADJUST',
    });
    expect(closed.statusCode, closed.body).toBe(200);
    expect(await codesOf('ticket_id', id)).toEqual({
      code_system: 'ATC',
      code_part: 'SENSOR',
      code_fault: 'POS',
      code_cause: 'SETTING',
      code_action: 'ADJUST',
      code_source: 'person',
      code_read_version: null,
    });
    // ADR 0330 point 8: what the app suggested is kept beside the person's check, so a correction can be told apart.
    const kept = await admin.query(
      'SELECT code_suggested FROM breakdown_report WHERE ticket_id = $1',
      [id],
    );
    expect(kept.rows[0].code_suggested).toEqual({
      version: FAULT_READER_VERSION,
      problem: 'Machine stopped',
      action_text: 'Fixed',
      system: null,
      part: null,
      fault: { code: 'NOWORK', word: 'stop', from: 'problem', sure: false },
      action: null,
    });
  });

  it('refuses a code that is not on its list and names the field', async () => {
    const { closed } = await closeWith(3, { system: 'ATC', part: 'GEARBOX' });
    expect(closed.statusCode).toBeGreaterThanOrEqual(400);
    expect(closed.statusCode).toBeLessThan(500);
    expect(closed.body).toContain('codes.part');
  });
});

describe('filling old reports', () => {
  let clear = '';
  let vague = '';
  let confirmed = '';

  beforeAll(async () => {
    clear = await history(PLANT, 2, 'Spindle bearing noise', 'Bearing replaced');
    vague = await history(PLANT, 2, 'Machine stopped', 'Checked, found ok');
    confirmed = await history(PLANT, 3, 'Air leakage', 'Pipe changed');
    await admin.query(
      `UPDATE breakdown_report SET code_system = 'PNU', code_part = 'PIPE', code_fault = 'LEAK',
         code_cause = 'WEAR', code_source = 'person' WHERE id = $1`,
      [confirmed],
    );
    await history(OTHER, 1, 'Coolant leakage', 'Pipe changed');
  });

  it('a dry run counts what it would store and writes nothing', async () => {
    const dry = await reread(PLANT, false);
    expect(dry).toMatchObject({ applied: false, toRead: 2, coded: 1, written: 0 });
    expect(dry.systems).toEqual([{ code: 'SPN', reports: 1 }]);
    expect(faultRereadLines(dry).at(-1)).toMatch(/^Dry run/);
    expect(await codesOf('id', clear)).toMatchObject({
      code_source: null,
      code_read_version: null,
    });
  });

  it('an apply stores sure codes, marks a vague report as read with no code, and never touches a person', async () => {
    const applied = await reread(PLANT, true);
    expect(applied).toMatchObject({ applied: true, toRead: 2, written: 2 });
    expect(await codesOf('id', clear)).toMatchObject({
      code_system: 'SPN',
      code_part: 'BEARING',
      code_fault: 'NOISE',
      code_source: 'read',
    });
    expect(await codesOf('id', vague)).toMatchObject({
      code_system: null,
      code_fault: null,
      code_source: null,
      code_read_version: FAULT_READER_VERSION,
    });
    expect(await codesOf('id', confirmed)).toMatchObject({
      code_system: 'PNU',
      code_cause: 'WEAR',
      code_source: 'person',
      code_read_version: null,
    });
  });

  it('a second apply writes nothing, and another plant is never read', async () => {
    expect(await reread(PLANT, true)).toMatchObject({ toRead: 0, written: 0 });
    const other = await admin.query(
      'SELECT code_source FROM breakdown_report WHERE tenant_id = $1',
      [OTHER],
    );
    expect(other.rows).toEqual([{ code_source: null }]);
  });

  it("drops the app's reading when the words change, and keeps a person's codes", async () => {
    await admin.query("UPDATE breakdown_report SET problem = 'Spindle noise' WHERE id = $1", [
      clear,
    ]);
    expect(await codesOf('id', clear)).toMatchObject({
      code_system: null,
      code_source: null,
      code_read_version: null,
    });
    await admin.query("UPDATE breakdown_report SET problem = 'Air leak at FRL' WHERE id = $1", [
      confirmed,
    ]);
    expect(await codesOf('id', confirmed)).toMatchObject({
      code_system: 'PNU',
      code_source: 'person',
    });
  });

  it('refuses a cause the app read, and codes with no source', async () => {
    await expect(
      admin.query("UPDATE breakdown_report SET code_cause = 'WEAR' WHERE id = $1", [vague]),
    ).rejects.toThrow(/report_code/);
    await expect(
      admin.query(
        "UPDATE breakdown_report SET code_system = 'SPN', code_source = 'read', code_read_version = 1, code_cause = 'WEAR' WHERE id = $1",
        [vague],
      ),
    ).rejects.toThrow(/report_code_cause_by_person/);
  });
});

describe('the codes:read command', () => {
  it('takes a plant and an optional --apply, like the other fill commands', () => {
    expect(parseArgs(['--tenant', 'cosmos'])).toMatchObject({ tenant: 'cosmos', apply: false });
    expect(parseArgs(['--tenant', 'cosmos', '--apply'])).toMatchObject({ apply: true });
    expect(() => parseArgs(['--apply'])).toThrow(/usage/);
  });
});
