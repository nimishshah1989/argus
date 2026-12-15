// ADR 0106: the glossary's reading of floor text is stored beside the worker's own words, on a ticket's problem and
// on a close report's problem, corrective action and root cause. The words are never changed. History rows get
// their reading from the re-read (the `glossary:backfill` command and the nightly `glossary.reread` job): a dry run
// reports exact counts and writes nothing, an apply writes them, and a second apply writes nothing.
// Every sentence here is invented.
import { hash } from '@node-rs/argon2';
import type { Pool } from 'pg';
import { withTenant } from '@uptimo/db';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildApp } from '../src/app.js';
import { rereadFloorText, rereadLines } from '../src/modules/tickets/index.js';
import { READ_FIELDS, storeReadings, type ReadField } from '../src/modules/tickets/repo/reading.js';
import { runRetentionJob } from '../src/retention.js';
import { parseArgs } from '../../../tools/glossary-backfill.js';
import { startTestDb, type TestDb } from './harness.js';

const LIVE = '41000000-0000-0000-0000-000000000001';
const HISTORY = '41000000-0000-0000-0000-000000000002';
const OTHER = '41000000-0000-0000-0000-000000000003';
const ASHA = '41000000-0000-0000-0000-000000000009';
const PASSWORD = 'correct-horse-battery';
const HOST = 'cosmos.localhost';
const machineOf = (tenant: string, n: number): string =>
  `41${tenant.slice(-1)}00000-0000-0000-0001-${String(n).padStart(12, '0')}`;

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
      'idempotency-key': `reading-${keyCounter}`,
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

const ticketRow = async (id: string) =>
  (await admin.query('SELECT problem, problem_norm, problem_terms FROM ticket WHERE id = $1', [id]))
    .rows[0];

const CODES = {
  failureComponent: 'BRG',
  failureMode: 'WORN',
  failureCause: 'MISALIGN',
  failureAction: 'REPLACE',
};

const reportRow = async (ticketId: string) =>
  (
    await admin.query(
      `SELECT problem, problem_norm, problem_terms, corrective_action, action_norm, action_terms,
              root_cause, cause_norm, cause_terms FROM breakdown_report WHERE ticket_id = $1`,
      [ticketId],
    )
  ).rows[0];

async function raise(machine: number, problem: string): Promise<string> {
  const raised = await post('/api/v1/tickets', {
    machineId: machineOf(LIVE, machine),
    problem,
    startNow: true,
  });
  expect(raised.statusCode, raised.body).toBe(201);
  return raised.json().ticket.id as string;
}

beforeAll(async () => {
  db = await startTestDb();
  admin = db.admin;
  await plant(LIVE, 'cosmos', 9);
  await plant(HISTORY, 'history', 1);
  await plant(OTHER, 'other', 1);
  const passwordHash = await hash(PASSWORD, {
    algorithm: 2,
    memoryCost: 19456,
    timeCost: 2,
    parallelism: 1,
  });
  await admin.query(
    "INSERT INTO person (id, tenant_id, name, team, title) VALUES ($1, $2, 'Asha', 'maintenance', 'Technician')",
    [ASHA, LIVE],
  );
  await admin.query(
    "INSERT INTO login (tenant_id, person_id, username, password_hash, role, shared) VALUES ($1, $2, 'asha', $3, 'technician', false)",
    [LIVE, ASHA, passwordHash],
  );
  // A live breakdown closes with the four failure codes; they are the plant's list, not what this test is about.
  await admin.query(
    `INSERT INTO list_item (tenant_id, list, code, label) VALUES
       ($1, 'failure_code', 'BRG', 'Bearing'), ($1, 'failure_code', 'WORN', 'Worn'),
       ($1, 'failure_code', 'MISALIGN', 'Misaligned'), ($1, 'failure_code', 'REPLACE', 'Replace')`,
    [LIVE],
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

describe('a new ticket stores both texts', () => {
  it('keeps the words as written and stores the reading beside them', async () => {
    const id = await raise(1, 'Coolant LEAKGE near the spindal');
    expect(await ticketRow(id)).toEqual({
      problem: 'Coolant LEAKGE near the spindal',
      problem_norm: 'coolant leakage near the spindle',
      problem_terms: ['coolant', 'leakage', 'spindle'],
    });
  });

  it('files three spellings and the Gujarati script under one term', async () => {
    for (const [index, problem] of ['leakage at pump', 'leakge', 'Lekage again', 'લીકેજ'].entries())
      await raise(2 + index, problem);
    const grouped = await admin.query(
      "SELECT count(*)::int AS n FROM ticket WHERE tenant_id = $1 AND problem_terms @> ARRAY['leakage']",
      [LIVE],
    );
    expect(grouped.rows[0].n).toBe(5);
    const written = await admin.query(
      "SELECT problem FROM ticket WHERE tenant_id = $1 AND problem_terms @> ARRAY['leakage'] ORDER BY reported_at, ref",
      [LIVE],
    );
    expect(written.rows.map((row) => row.problem)).toEqual([
      'Coolant LEAKGE near the spindal',
      'leakage at pump',
      'leakge',
      'Lekage again',
      'લીકેજ',
    ]);
  });

  it('stores an empty list, not NULL, when the glossary knows no word in it', async () => {
    const id = await raise(6, 'Zzyx qwv');
    expect(await ticketRow(id)).toMatchObject({ problem_norm: 'zzyx qwv', problem_terms: [] });
  });

  it("reads with the plant's own confirmed spellings, and only the active ones", async () => {
    await admin.query(
      `INSERT INTO glossary_term (tenant_id, source, english, direction, active) VALUES
         ($1, 'tapakvu', 'leakage', 'gu-Latn', true), ($1, 'ghasaro', 'worn', 'gu-Latn', false)`,
      [LIVE],
    );
    const id = await raise(7, 'tapakvu ghasaro');
    expect(await ticketRow(id)).toMatchObject({
      problem_norm: 'leakage ghasaro',
      problem_terms: ['leakage'],
    });
  });

  it('does not put the reading in the reply: screens show the words as written', async () => {
    const raised = await post('/api/v1/tickets', {
      machineId: machineOf(LIVE, 8),
      problem: 'Presure low',
      startNow: true,
    });
    expect(raised.json().ticket.problem).toBe('Presure low');
    expect(JSON.stringify(raised.json())).not.toContain('pressure low');
  });
});

describe('a close report stores both texts', () => {
  it('reads the problem, the corrective action and the root cause; an empty field has no reading', async () => {
    const full = await raise(9, 'Hydrolic presure low');
    const closed = await post(`/api/v1/tickets/${full}/close`, {
      personId: ASHA,
      kind: 'report',
      report: {
        problem: 'Hydrolic presure low',
        correctiveAction: 'Replaced the brocken paip',
        rootCause: 'Clemp was dhilu',
        ...CODES,
      },
    });
    expect(closed.statusCode, closed.body).toBe(200);
    expect(await reportRow(full)).toEqual({
      problem: 'Hydrolic presure low',
      problem_norm: 'hydraulic pressure low',
      problem_terms: ['hydraulic', 'pressure'],
      corrective_action: 'Replaced the brocken paip',
      action_norm: 'replace the broken pipe',
      action_terms: ['replace', 'broken', 'pipe'],
      root_cause: 'Clemp was dhilu',
      cause_norm: 'clamp was loose',
      cause_terms: ['clamp', 'loose'],
    });

    const bare = (
      await admin.query("SELECT id FROM ticket WHERE tenant_id = $1 AND problem = 'leakge'", [LIVE])
    ).rows[0].id as string;
    const second = await post(`/api/v1/tickets/${bare}/close`, {
      personId: ASHA,
      kind: 'report',
      report: { correctiveAction: 'Tightened', ...CODES },
    });
    expect(second.statusCode, second.body).toBe(200);
    expect(await reportRow(bare)).toMatchObject({
      problem_terms: ['leakage'],
      action_norm: 'tightened',
      action_terms: [],
      root_cause: null,
      cause_norm: null,
      cause_terms: null,
    });
  });
});

/** A history row as an import leaves it: words, no reading. */
async function historyTicket(tenant: string, n: number, problem: string): Promise<string> {
  const result = await admin.query(
    `INSERT INTO ticket (tenant_id, ref, kind, status, machine_id, problem, reported_at, closed_at,
                         close_kind, raised_channel, severity)
     VALUES ($1, $2, 'stopped', 'closed', $3, $4, '2026-03-10T04:00:00Z', '2026-03-10T05:00:00Z',
             'report', 'import', 'S3') RETURNING id`,
    [tenant, `BD-9${String(n).padStart(3, '0')}`, machineOf(tenant, 1), problem],
  );
  return result.rows[0].id as string;
}

async function historyReport(
  tenant: string,
  ticketId: string,
  text: { problem: string; action: string | null; cause: string | null },
): Promise<void> {
  await admin.query(
    `INSERT INTO breakdown_report (tenant_id, ticket_id, machine_id, date, shift_code, problem,
                                   corrective_action, root_cause)
     VALUES ($1, $2, $3, '2026-03-10', '1', $4, $5, $6)`,
    [tenant, ticketId, machineOf(tenant, 1), text.problem, text.action, text.cause],
  );
}

/** Every original and every reading of a plant, to prove what a run did and did not touch. */
async function snapshot(tenant: string): Promise<{ words: string; readings: string }> {
  const result = await admin.query(
    `SELECT md5(string_agg(words, '|' ORDER BY id)) AS words, md5(string_agg(readings, '|' ORDER BY id)) AS readings
     FROM (
       SELECT id::text, problem AS words, concat_ws('~', problem_norm, problem_terms::text, 'x') AS readings
         FROM ticket WHERE tenant_id = $1
       UNION ALL
       SELECT id::text, concat_ws('~', problem, corrective_action, root_cause),
              concat_ws('~', problem_norm, problem_terms::text, action_norm, action_terms::text, cause_norm,
                        cause_terms::text, 'x')
         FROM breakdown_report WHERE tenant_id = $1
     ) rows`,
    [tenant],
  );
  return result.rows[0];
}

const reread = (tenant: string, apply: boolean) =>
  withTenant(db.app, tenant, (client) => rereadFloorText(client, tenant, { apply }));

describe('a reading never outlives its words', () => {
  it('is emptied when the words change without a new reading, and kept when one comes with them', async () => {
    const id = await historyTicket(OTHER, 1, 'Spindal noise reported by Zed');
    await historyReport(OTHER, id, {
      problem: 'Spindal noise',
      action: 'Chek by Zed',
      cause: 'Bering',
    });
    expect((await reread(OTHER, true)).written).toBe(4);
    expect((await ticketRow(id)).problem_norm).toBe('spindle noise reported by zed');

    // What the erasure of a leaver does: plain SQL on the words, no glossary at hand.
    await admin.query(
      `UPDATE ticket SET problem = regexp_replace(problem, 'Zed', 'Former staff') WHERE id = $1`,
      [id],
    );
    await admin.query(
      `UPDATE breakdown_report SET corrective_action = regexp_replace(corrective_action, 'Zed', 'Former staff')
       WHERE ticket_id = $1`,
      [id],
    );
    expect(await ticketRow(id)).toEqual({
      problem: 'Spindal noise reported by Former staff',
      problem_norm: null,
      problem_terms: null,
    });
    expect(await reportRow(id)).toMatchObject({
      problem_terms: ['spindle', 'noise'],
      action_norm: null,
      action_terms: null,
      cause_terms: ['bearing'],
    });

    // The next run reads the new words; the name is gone from the reading too.
    const again = await reread(OTHER, true);
    expect(again.written).toBe(2);
    expect((await ticketRow(id)).problem_norm).toBe('spindle noise reported by former staff');
    expect(await reportRow(id)).toMatchObject({
      corrective_action: 'Chek by Former staff',
      action_norm: 'check by former staff',
      action_terms: ['check'],
    });
    const left = await admin.query(
      `SELECT (SELECT count(*) FROM ticket WHERE tenant_id = $1 AND problem_norm ~* 'zed')::int
            + (SELECT count(*) FROM breakdown_report WHERE tenant_id = $1
                 AND concat_ws(' ', problem_norm, action_norm, cause_norm) ~* 'zed')::int AS n`,
      [OTHER],
    );
    expect(left.rows[0].n).toBe(0);

    // A write that brings its own reading keeps it.
    await admin.query(
      `UPDATE ticket SET problem = 'Motar hot', problem_norm = 'motor hot', problem_terms = '{motor,hot}'
       WHERE id = $1`,
      [id],
    );
    expect((await ticketRow(id)).problem_terms).toEqual(['motor', 'hot']);
  });

  it('refuses half a reading, and a reading of a field that has no words', async () => {
    const id = await historyTicket(OTHER, 2, 'Fan noise');
    await historyReport(OTHER, id, { problem: 'Fan noise', action: null, cause: null });
    await expect(
      admin.query(`UPDATE ticket SET problem_norm = 'fan noise' WHERE id = $1`, [id]),
    ).rejects.toThrow(/ticket_problem_reading/);
    await expect(
      admin.query(
        `UPDATE breakdown_report SET cause_norm = 'x', cause_terms = '{}' WHERE ticket_id = $1`,
        [id],
      ),
    ).rejects.toThrow(/report_cause_reading_has_words/);
  });
});

describe('the re-read of history rows', () => {
  let ids: string[];
  let before: { words: string; readings: string };

  beforeAll(async () => {
    ids = [];
    const problems = ['Coolant leakge', 'Lekage at pamp', 'leakage', 'Door open', 'Zzyx'];
    for (const [index, problem] of problems.entries())
      ids.push(await historyTicket(HISTORY, index + 1, problem));
    await historyReport(HISTORY, ids[0] as string, {
      problem: 'Coolant leakge',
      action: 'Replaced paip',
      cause: 'Paip brocken',
    });
    await historyReport(HISTORY, ids[1] as string, {
      problem: 'Lekage at pamp',
      action: 'Tightened',
      cause: null,
    });
    before = await snapshot(HISTORY);
  });

  it('a dry run reports exact counts per field and per term, and writes nothing', async () => {
    const dry = await reread(HISTORY, false);
    expect(dry).toEqual({
      applied: false,
      written: 0,
      fields: [
        { table: 'ticket', field: 'problem', rows: 5, unread: 5, stale: 0 },
        { table: 'breakdown_report', field: 'problem', rows: 2, unread: 2, stale: 0 },
        { table: 'breakdown_report', field: 'corrective_action', rows: 2, unread: 2, stale: 0 },
        { table: 'breakdown_report', field: 'root_cause', rows: 1, unread: 1, stale: 0 },
      ],
      terms: [
        { term: 'leakage', texts: 5, spellings: { leakge: 2, lekage: 2, leakage: 1 } },
        { term: 'pipe', texts: 2, spellings: { paip: 2 } },
        { term: 'coolant', texts: 2, spellings: { coolant: 2 } },
        { term: 'pump', texts: 2, spellings: { pamp: 2 } },
        { term: 'broken', texts: 1, spellings: { brocken: 1 } },
        { term: 'door', texts: 1, spellings: { door: 1 } },
        { term: 'open', texts: 1, spellings: { open: 1 } },
        { term: 'replace', texts: 1, spellings: { replaced: 1 } },
      ].sort((a, b) => b.texts - a.texts || a.term.localeCompare(b.term)),
    });
    expect(await snapshot(HISTORY)).toEqual(before);
    expect(rereadLines(dry)).toEqual([
      'ticket.problem: 5 rows with words, 5 not read yet, 0 out of date',
      'breakdown_report.problem: 2 rows with words, 2 not read yet, 0 out of date',
      'breakdown_report.corrective_action: 2 rows with words, 2 not read yet, 0 out of date',
      'breakdown_report.root_cause: 1 rows with words, 1 not read yet, 0 out of date',
      '  leakage: 5 texts (leakge 2, lekage 2, leakage 1)',
      '  coolant: 2 texts (coolant 2)',
      '  pipe: 2 texts (paip 2)',
      '  pump: 2 texts (pamp 2)',
      '  broken: 1 texts (brocken 1)',
      '  door: 1 texts (door 1)',
      '  open: 1 texts (open 1)',
      '  replace: 1 texts (replaced 1)',
      'Dry run: 10 readings would be written. Run again with --apply to store them.',
    ]);
  });

  it('an apply stores every reading, changes no word and leaves other plants alone', async () => {
    const other = await snapshot(OTHER);
    const live = await snapshot(LIVE);
    const applied = await reread(HISTORY, true);
    expect(applied.written).toBe(10);
    expect(rereadLines(applied).at(-1)).toBe('Wrote 10 of 10 readings.');
    const after = await snapshot(HISTORY);
    expect(after.words).toBe(before.words);
    expect(after.readings).not.toBe(before.readings);
    expect(await ticketRow(ids[1] as string)).toEqual({
      problem: 'Lekage at pamp',
      problem_norm: 'leakage at pump',
      problem_terms: ['leakage', 'pump'],
    });
    expect(await reportRow(ids[0] as string)).toMatchObject({
      corrective_action: 'Replaced paip',
      action_norm: 'replace pipe',
      cause_terms: ['pipe', 'broken'],
    });
    expect(await snapshot(OTHER)).toEqual(other);
    expect(await snapshot(LIVE)).toEqual(live);
  });

  it('a second apply writes nothing', async () => {
    const settled = await snapshot(HISTORY);
    const second = await reread(HISTORY, true);
    expect(second.written).toBe(0);
    expect(second.terms).toEqual([]);
    expect(second.fields.every((field) => field.unread === 0 && field.stale === 0)).toBe(true);
    expect(rereadLines(second).at(-1)).toBe('Every reading is up to date; nothing to write.');
    expect(await snapshot(HISTORY)).toEqual(settled);
  });

  it('re-reads only the rows a new confirmed spelling changes, through the nightly job', async () => {
    await admin.query(
      `INSERT INTO glossary_term (tenant_id, source, english, direction) VALUES ($1, 'zzyx', 'noise', 'gu-Latn')`,
      [HISTORY],
    );
    const dry = await reread(HISTORY, false);
    expect(dry.fields[0]).toEqual({
      table: 'ticket',
      field: 'problem',
      rows: 5,
      unread: 0,
      stale: 1,
    });
    expect(dry.terms).toEqual([{ term: 'noise', texts: 1, spellings: { zzyx: 1 } }]);

    const job = await runRetentionJob(db.app, 'glossary.reread', {
      now: new Date(),
      tenantId: HISTORY,
    });
    expect(job).toMatchObject({ tenants: 1, affected: 1 });
    expect(await ticketRow(ids[4] as string)).toEqual({
      problem: 'Zzyx',
      problem_norm: 'noise',
      problem_terms: ['noise'],
    });
    expect(
      (await runRetentionJob(db.app, 'glossary.reread', { now: new Date(), tenantId: HISTORY }))
        .affected,
    ).toBe(0);
  });

  it('does not put an older reading over one another run stored meanwhile', async () => {
    const id = ids[3] as string;
    // This run read the row as it was; before it wrote, another run (with a newer glossary) stored a reading.
    await admin.query(
      `UPDATE ticket SET problem_norm = 'gate open', problem_terms = '{gate,open}' WHERE id = $1`,
      [id],
    );
    const written = await withTenant(db.app, HISTORY, (client) =>
      storeReadings(client, HISTORY, READ_FIELDS[0] as ReadField, [
        { id, text: 'Door open', was: 'door open', norm: 'door open', terms: ['door', 'open'] },
      ]),
    );
    expect(written).toBe(0);
    expect((await ticketRow(id)).problem_norm).toBe('gate open');
    // The next run sees the difference itself and settles it.
    expect((await reread(HISTORY, true)).written).toBe(1);
    expect((await ticketRow(id)).problem_terms).toEqual(['door', 'open']);
  });

  it('every live plant row was already read at write time', async () => {
    const live = await reread(LIVE, false);
    expect(live.fields.map((field) => field.unread + field.stale)).toEqual([0, 0, 0, 0]);
  });
});

describe('the glossary:backfill command line', () => {
  it('is a dry run unless --apply is given, and refuses what it does not know', () => {
    expect(parseArgs(['--tenant', 'cosmos'])).toEqual({
      tenant: 'cosmos',
      apply: false,
      allowRemote: false,
      productionConfirm: false,
    });
    expect(parseArgs(['--apply', '--tenant', 'cosmos', '--allow-remote']).apply).toBe(true);
    expect(() => parseArgs(['--apply'])).toThrow(/usage/);
    expect(() => parseArgs(['--tenant', 'cosmos', '--force'])).toThrow(/unknown argument --force/);
    expect(() => parseArgs(['--tenant', 'cosmos', 'export.xlsx'])).toThrow(/unknown argument/);
  });
});
