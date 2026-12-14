import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { workbookBytes } from '@uptimo/shared/xlsx';
import { readWorkbook } from '../../../tools/answer-key/xlsx.js';
import { A, M_FREE, startFixture, type Fixture, type Res } from './plant-settings-fixture.js';

/**
 * Spares end to end (ADR 0090), through the real routes: the stock file in with the plant's own headings, the pick
 * list at close-out with its stock guard, the consumption file out, the storekeeper's queue and the critical list.
 */
let f: Fixture;
let keys = 0;
const dir = mkdtempSync(join(tmpdir(), 'uptimo-spares-'));

beforeAll(async () => {
  f = await startFixture();
}, 180_000);
afterAll(async () => {
  await f.stop();
  rmSync(dir, { recursive: true, force: true });
});

const tech = () => f.tokens.technician!;
const sup = () => f.tokens.supervisor!;
const post = (url: string, token: string, payload: object = {}): Promise<Res> =>
  f.app.inject({
    method: 'POST',
    url,
    headers: {
      host: 'plant-a.localhost',
      'content-type': 'application/json',
      'idempotency-key': `spares-${(keys += 1)}`,
      authorization: `Bearer ${token}`,
    },
    payload,
  });
const get = (url: string, token: string): Promise<Res> => f.call('GET', url, token);
const upload = (bytes: Uint8Array | Buffer, token = sup()): Promise<Res> =>
  f.app.inject({
    method: 'POST',
    url: '/api/v1/spares/stock/upload',
    headers: {
      host: 'plant-a.localhost',
      'content-type': 'application/octet-stream',
      'x-file-name': encodeURIComponent('stock 14 Dec.xlsx'),
      authorization: `Bearer ${token}`,
    },
    payload: Buffer.from(bytes),
  });

/** A stock list as a plant might export it: a title line, then its own headings. None of these are Argus words. */
const stockFile = (
  rows: (string | number)[][],
  headings = ['Item', 'Description', 'UoM', 'Qty on hand'],
) => workbookBytes([{ name: 'Sheet1', rows: [['Stock list'], [], headings, ...rows] }]);
const MAPPING = { code: 'Item', name: 'Description', stock: 'Qty on hand', unit: 'UoM' };

async function loadStock(rows: (string | number)[][], asOf?: string): Promise<Res> {
  const up = await upload(stockFile(rows));
  expect(up.statusCode).toBe(200);
  return post(`/api/v1/spares/stock/batches/${up.json().batchId}/load`, sup(), {
    mapping: MAPPING,
    ...(asOf ? { asOf } : {}),
  });
}

const spare = async (q: string) =>
  (await get(`/api/v1/spares?q=${encodeURIComponent(q)}`, sup())).json().spares[0];

/** The sheet of a downloaded consumption file, as rows. */
function sheet(reply: Res): (string | number | null)[][] {
  const file = join(dir, `out-${(keys += 1)}.xlsx`);
  writeFileSync(file, reply.rawPayload);
  return readWorkbook(file)['Spares used'] ?? [];
}

async function openTicket(): Promise<string> {
  const raised = await post('/api/v1/tickets', tech(), {
    machineId: M_FREE,
    problem: 'Spindle bearing noise',
  });
  expect(raised.statusCode).toBe(201);
  const id = raised.json().ticket.id as string;
  expect((await post(`/api/v1/tickets/${id}/start`, tech())).statusCode).toBe(200);
  return id;
}

describe('the stock file', () => {
  it('shows the headings and first rows, guesses nothing, and loads only after a person chose the columns', async () => {
    const up = await upload(
      stockFile([
        ['B-6204', 'Bearing 6204 ZZ', 'nos', 10],
        ['OS-35', 'Oil seal 35x52x7', 'nos', '4'],
        ['VB-52', 'V belt B-52', 'nos', 0],
        ['', 'No code', 'nos', 3],
      ]),
    );
    expect(up.statusCode).toBe(200);
    expect(up.json()).toMatchObject({
      fileName: 'stock 14 Dec.xlsx',
      headers: ['Item', 'Description', 'UoM', 'Qty on hand'],
      rowCount: 4,
      mapping: {},
      problem: null,
    });
    expect(up.json().sample[0]).toEqual(['B-6204', 'Bearing 6204 ZZ', 'nos', '10']);
    const batch = up.json().batchId as string;

    const check = await post(`/api/v1/spares/stock/batches/${batch}/check`, sup(), {
      mapping: MAPPING,
    });
    expect(check.json().counts).toEqual({ new: 3, changed: 0, same: 0, error: 1 });
    expect(check.json().rows[0]).toMatchObject({
      row: 7,
      state: 'error',
      problem: 'The spare code is empty',
    });
    expect((await get('/api/v1/spares', sup())).json().counts.all).toBe(0);

    const load = await post(`/api/v1/spares/stock/batches/${batch}/load`, sup(), {
      mapping: MAPPING,
    });
    expect(load.json().counts).toEqual({ new: 3, changed: 0, same: 0, error: 1 });
    const list = (await get('/api/v1/spares', sup())).json();
    expect(list.counts).toMatchObject({ all: 3, pending: 0 });
    expect(
      list.spares.map((s: { code: string; stockNow: number }) => [s.code, s.stockNow]),
    ).toEqual([
      ['B-6204', 10],
      ['OS-35', 4],
      ['VB-52', 0],
    ]);
    // The same upload cannot be loaded twice.
    expect(
      (await post(`/api/v1/spares/stock/batches/${batch}/load`, sup(), { mapping: MAPPING }))
        .statusCode,
    ).toBe(409);
  });

  it('refuses a file with a wrong column in words a person can act on, and loads nothing', async () => {
    const wrong = await upload(
      stockFile(
        [['B-6204', 'Bearing 6204 ZZ', 'nos', 99]],
        ['Item', 'Description', 'UoM', 'Closing balance'],
      ),
    );
    expect(wrong.statusCode).toBe(200);
    const said =
      'This file has no column "Qty on hand", which was chosen for the stock quantity. This file has: Item, Description, UoM, Closing balance. Choose the right column, or upload the right file.';
    // Last time's columns do not fit: the upload says so before anyone presses Load.
    expect(wrong.json().problem).toBe(said);
    expect(wrong.json().mapping).toEqual({ code: 'Item', name: 'Description', unit: 'UoM' });
    const load = await post(`/api/v1/spares/stock/batches/${wrong.json().batchId}/load`, sup(), {
      mapping: MAPPING,
    });
    expect(load.statusCode).toBe(422);
    expect(load.json().error).toMatchObject({
      code: 'validation',
      field: 'mapping',
      message: said,
    });
    expect((await spare('B-6204')).stockNow).toBe(10);
  });

  it('refuses what is not a spreadsheet, and anyone below a supervisor', async () => {
    const junk = await upload(Buffer.from([0, 1, 2, 3, 0, 0]));
    expect(junk.statusCode).toBe(422);
    expect(junk.json().error.message).toMatch(/Upload an Excel file/);
    expect((await upload(stockFile([['X', 'Y', 'nos', 1]]), tech())).statusCode).toBe(403);
    expect((await get('/api/v1/spares', f.tokens.operator!)).statusCode).toBe(403);
  });
});

describe('the pick list at close-out and the consumption file', () => {
  it('closes a ticket with two spares: stock drops exactly, the file holds the two lines once, the next is empty', async () => {
    const ticket = await openTicket();
    const bearing = await spare('B-6204');
    const seal = await spare('oil seal');
    const one = await post(`/api/v1/tickets/${ticket}/spares`, tech(), {
      spareId: bearing.id,
      qty: 2,
    });
    const two = await post(`/api/v1/tickets/${ticket}/spares`, tech(), {
      spareId: seal.id,
      qty: 1.5,
    });
    expect([one.statusCode, two.statusCode]).toEqual([200, 200]);
    const closed = await post(`/api/v1/tickets/${ticket}/close`, tech(), {
      kind: 'no_report',
      note: 'Bearing changed',
    });
    expect(closed.statusCode).toBe(200);

    expect((await spare('B-6204')).stockNow).toBe(8);
    expect((await spare('OS-35')).stockNow).toBe(2.5);
    const lines = (await get(`/api/v1/tickets/${ticket}/spares`, tech())).json().lines;
    expect(lines.map((l: { code: string; qty: number }) => [l.code, l.qty])).toEqual([
      ['B-6204', 2],
      ['OS-35', 1.5],
    ]);

    expect((await get('/api/v1/spares/consumption', sup())).json()).toEqual({
      waiting: 2,
      files: [],
    });
    const made = await post('/api/v1/spares/consumption/file', sup());
    expect(made.statusCode).toBe(200);
    expect(made.json()).toMatchObject({ lines: 2 });
    expect(made.json().fileName).toMatch(/^spares-used-.*\.xlsx$/);
    const fileAt = `/api/v1/spares/consumption/file?sentAt=${encodeURIComponent(made.json().sentAt)}`;
    const file = await get(fileAt, sup());
    expect(file.statusCode).toBe(200);
    expect(file.headers['content-disposition']).toBe(
      `attachment; filename="${made.json().fileName}"`,
    );
    const ref = closed.json().ticket.ref as string;
    const today = new Date().toISOString().slice(0, 10);
    expect(sheet(file)).toEqual([
      ['Spare code', 'Spare name', 'Quantity', 'Unit', 'Used on', 'Ticket', 'Machine', 'Note'],
      ['B-6204', 'Bearing 6204 ZZ', 2, 'nos', today, ref, 'VC-01'],
      ['OS-35', 'Oil seal 35x52x7', 1.5, 'nos', today, ref, 'VC-01'],
    ]);

    // Nothing new: no second file, and the lines are marked as sent.
    const again = await post('/api/v1/spares/consumption/file', sup());
    expect(again.statusCode).toBe(409);
    expect(again.json().error.message).toBe('Nothing new was used since the last file.');
    const state = (await get('/api/v1/spares/consumption', sup())).json();
    expect(state.waiting).toBe(0);
    expect(state.files).toEqual([made.json()]);
    // The same file can be had again by its time, and it is the same two lines.
    expect(sheet(await get(fileAt, sup()))).toEqual(sheet(file));
    // A line the stores already have cannot be withdrawn here.
    const refused = await post(`/api/v1/spare-lines/${one.json().line.id}/void`, tech());
    expect(refused.statusCode).toBe(409);
    expect(refused.json().error.message).toMatch(/already went to the stores/);
  });

  it('two people pressing at once never get the same line twice', async () => {
    const ticket = await openTicket();
    const belt = await spare('VB-52');
    await loadStock([['VB-52', 'V belt B-52', 'nos', 5]]);
    expect(
      (await post(`/api/v1/tickets/${ticket}/spares`, tech(), { spareId: belt.id, qty: 1 }))
        .statusCode,
    ).toBe(200);
    const both = await Promise.all([
      post('/api/v1/spares/consumption/file', sup()),
      post('/api/v1/spares/consumption/file', f.tokens.head!),
    ]);
    expect(both.map((r) => r.statusCode).sort()).toEqual([200, 409]);
    await post(`/api/v1/tickets/${ticket}/close`, tech(), {
      kind: 'no_report',
      note: 'Belt changed',
    });
  });

  it('will not take stock below zero without a listed reason, and records the reason when one is given', async () => {
    const ticket = await openTicket();
    const seal = await spare('OS-35');
    const refused = await post(`/api/v1/tickets/${ticket}/spares`, tech(), {
      spareId: seal.id,
      qty: 3,
    });
    expect(refused.statusCode).toBe(409);
    expect(refused.json().error).toMatchObject({
      field: 'overrideReason',
      message:
        'Only 2.5 nos of Oil seal 35x52x7 in stock by the last stock file. Give a reason to use 3.',
    });
    expect((await spare('OS-35')).stockNow).toBe(2.5);
    const bad = await post(`/api/v1/tickets/${ticket}/spares`, tech(), {
      spareId: seal.id,
      qty: 3,
      overrideReason: 'because',
    });
    expect(bad.statusCode).toBe(422);
    const lineId = '30000000-0000-4000-8000-000000000001';
    const body = { id: lineId, spareId: seal.id, qty: 3, overrideReason: 'received_not_posted' };
    const ok = await post(`/api/v1/tickets/${ticket}/spares`, tech(), body);
    expect(ok.json().line).toMatchObject({ id: lineId, overrideReason: 'received_not_posted' });
    // The same line sent again on a bad network is written once.
    expect((await post(`/api/v1/tickets/${ticket}/spares`, tech(), body)).json().line.id).toBe(
      lineId,
    );
    expect((await spare('OS-35')).stockNow).toBe(-0.5);
    const audit = await f.admin.query(
      "SELECT after FROM audit_log WHERE action = 'spare.line.override' AND entity_id = $1",
      [lineId],
    );
    expect(audit.rows).toEqual([
      { after: { qty: 3, reason: 'received_not_posted', spareId: seal.id } },
    ]);
    // A line withdrawn before it went to the stores gives the stock back.
    expect((await post(`/api/v1/spare-lines/${lineId}/void`, tech())).statusCode).toBe(200);
    expect((await spare('OS-35')).stockNow).toBe(2.5);
    await post(`/api/v1/tickets/${ticket}/close`, tech(), {
      kind: 'no_report',
      note: 'Seal changed',
    });
  });

  it('counts a line against a new stock figure unless the stores had it before the figure was taken', async () => {
    // B-6204: 10 in the first file, 2 used and already sent. A new file taken after that send says 8: stock is 8.
    await loadStock([['B-6204', 'Bearing 6204 ZZ', 'nos', 8]]);
    expect((await spare('B-6204')).stockNow).toBe(8);
    // Used after the new file, not yet sent: comes off.
    const ticket = await openTicket();
    const bearing = await spare('B-6204');
    await post(`/api/v1/tickets/${ticket}/spares`, tech(), { spareId: bearing.id, qty: 1 });
    expect((await spare('B-6204')).stockNow).toBe(7);
    // A file taken from SAP before that line reached the stores cannot contain it: it still comes off.
    const earlier = new Date().toISOString();
    await new Promise((resolve) => setTimeout(resolve, 20));
    await post('/api/v1/spares/consumption/file', sup());
    await loadStock([['B-6204', 'Bearing 6204 ZZ', 'nos', 8]], earlier);
    expect((await spare('B-6204')).stockNow).toBe(7);
    // A file taken after the stores had the line already contains it.
    await loadStock([['B-6204', 'Bearing 6204 ZZ', 'nos', 7]]);
    expect((await spare('B-6204')).stockNow).toBe(7);
    await post(`/api/v1/tickets/${ticket}/close`, tech(), { kind: 'no_report', note: 'Done' });
  });
});

describe('not in the list, the queue and the critical list', () => {
  it('a typed name never holds the job up, waits for the storekeeper, and moves its lines when matched', async () => {
    const ticket = await openTicket();
    const typed = await post(`/api/v1/tickets/${ticket}/spares`, tech(), {
      typedName: 'bering 6204 zz',
      qty: 1,
    });
    expect(typed.statusCode).toBe(200);
    expect(typed.json().line).toMatchObject({ name: 'bering 6204 zz', pending: true });
    // The same spelling typed again is the same waiting name, not a second one.
    await post(`/api/v1/tickets/${ticket}/spares`, tech(), { typedName: 'Bering 6204 ZZ', qty: 1 });
    const waiting = (await get('/api/v1/spares/queue', sup())).json().names;
    expect(waiting).toHaveLength(1);
    expect(waiting[0]).toMatchObject({ lines: 2, reports: 0 });
    expect(waiting[0].suggestions[0]).toMatchObject({ code: 'B-6204', name: 'Bearing 6204 ZZ' });
    expect((await get('/api/v1/spares/queue', tech())).statusCode).toBe(403);

    const before = (await spare('B-6204')).stockNow as number;
    const merged = await post(`/api/v1/spares/${waiting[0].spare.id}/merge`, sup(), {
      intoSpareId: waiting[0].suggestions[0].id,
    });
    expect(merged.json().spare).toMatchObject({ code: 'B-6204', stockNow: before - 2 });
    expect(merged.json().spare.aliases).toContain('bering 6204 zz');
    expect((await get('/api/v1/spares/queue', sup())).json().names).toEqual([]);
    // From now on the misspelling is that spare: the picker finds it and a typed line lands on it.
    expect((await spare('bering')).code).toBe('B-6204');
    const next = await post(`/api/v1/tickets/${ticket}/spares`, tech(), {
      typedName: 'BERING 6204 zz',
      qty: 1,
    });
    expect(next.json().line).toMatchObject({ code: 'B-6204', pending: false });

    // A name that is a new part joins the list under the code the storekeeper gives.
    await post(`/api/v1/tickets/${ticket}/spares`, tech(), {
      typedName: 'Coolant pump 0.25 HP',
      qty: 1,
    });
    const fresh = (await get('/api/v1/spares/queue', sup())).json().names[0];
    expect(fresh.suggestions).toEqual([]);
    const taken = await post(`/api/v1/spares/${fresh.spare.id}/accept`, sup(), { code: 'b-6204' });
    expect(taken.statusCode).toBe(409);
    const accepted = await post(`/api/v1/spares/${fresh.spare.id}/accept`, sup(), {
      code: 'CP-025',
    });
    expect(accepted.json().spare).toMatchObject({ code: 'CP-025', pending: false, stockNow: null });
    await post(`/api/v1/tickets/${ticket}/close`, tech(), { kind: 'no_report', note: 'Done' });
  });

  it('collects the spellings of old reports as names that wait, and writes no line for them', async () => {
    await f.admin.query(
      `INSERT INTO breakdown_report (tenant_id, machine_id, date, shift_code, problem, spare_used)
       VALUES ($1, $2, '2026-03-01', 'DAY', 'Leak', 'Hyd. hose 1/2 inch, bering 6204 zz'),
              ($1, $2, '2026-03-02', 'DAY', 'Leak', 'hyd. hose 1/2 inch'), ($1, $2, '2026-03-03', 'DAY', 'Noise', 'No')`,
      [A, M_FREE],
    );
    const lines = async () =>
      Number((await f.admin.query('SELECT count(*) AS n FROM spare_issue')).rows[0].n);
    const before = await lines();
    const first = await post('/api/v1/spares/queue/collect', sup());
    // Two spellings in the reports; one is already another spelling of B-6204, one is new.
    expect(first.json()).toEqual({ spellings: 2, known: 1, added: 1 });
    expect((await post('/api/v1/spares/queue/collect', sup())).json()).toEqual({
      spellings: 2,
      known: 2,
      added: 0,
    });
    const names = (await get('/api/v1/spares/queue', sup())).json().names;
    expect(
      names.map((n: { spare: { name: string }; reports: number }) => [n.spare.name, n.reports]),
    ).toEqual([['Hyd. hose 1/2 inch', 2]]);
    expect(await lines()).toBe(before);
  });

  it('asks a supervisor once about a spare used on three jobs, and keeps a no', async () => {
    const belt = await spare('VB-52');
    for (let i = 0; i < 2; i++) {
      const ticket = await openTicket();
      await post(`/api/v1/tickets/${ticket}/spares`, tech(), { spareId: belt.id, qty: 1 });
      await post(`/api/v1/tickets/${ticket}/close`, tech(), { kind: 'no_report', note: 'Belt' });
    }
    const asked = (await get('/api/v1/spares/critical', sup())).json();
    expect(asked.list).toEqual([]);
    const candidate = asked.candidates.find(
      (c: { spare: { code: string } }) => c.spare.code === 'VB-52',
    );
    expect(candidate).toMatchObject({ jobs: 3, waits: 0 });
    expect(
      (await post(`/api/v1/spares/${belt.id}/critical`, tech(), { critical: true })).statusCode,
    ).toBe(403);
    const no = await post(`/api/v1/spares/${belt.id}/critical`, sup(), { critical: false });
    expect(no.json().spare).toMatchObject({ critical: false, criticalDecided: true });
    const after = (await get('/api/v1/spares/critical', sup())).json();
    expect(
      after.candidates.some((c: { spare: { code: string } }) => c.spare.code === 'VB-52'),
    ).toBe(false);
    await post(`/api/v1/spares/${belt.id}/critical`, sup(), { critical: true });
    expect(
      (await get('/api/v1/spares/critical', sup()))
        .json()
        .list.map((s: { code: string }) => s.code),
    ).toEqual(['VB-52']);
    // Low stock: a minimum is set by hand, and the list says so.
    const patched = await f.call('PATCH', `/api/v1/spares/${belt.id}`, sup(), { minQty: 5 });
    expect(patched.json().spare).toMatchObject({ minQty: 5, low: true });
    expect(
      (await get('/api/v1/spares?filter=low', sup()))
        .json()
        .spares.map((s: { code: string }) => s.code),
    ).toEqual(['VB-52']);
  });
});

describe('the analysis', () => {
  it('counts lines per spare and machine, and shows money only when a line has a price and the reader may see it', async () => {
    const today = new Date().toISOString().slice(0, 10);
    const url = `/api/v1/spares/analysis?from=${today}&to=${today}`;
    const plain = (await get(url, f.tokens.head!)).json();
    expect(plain.hasCost).toBe(false);
    expect(plain.totals.cost).toBeNull();
    expect(plain.totals.lines).toBeGreaterThan(5);
    expect(plain.byMachine).toEqual([
      {
        key: M_FREE,
        label: 'VC-01',
        jobs: plain.totals.jobs,
        lines: plain.totals.lines,
        cost: null,
      },
    ]);
    expect(plain.byProblem[0].label).toBe('No problem code on the report');
    expect(plain.bySpare[0]).toMatchObject({ label: 'B-6204 · Bearing 6204 ZZ', unit: 'nos' });

    // A stock file with a price: later lines carry the price of the day.
    const up = await upload(
      stockFile(
        [['CP-025', 'Coolant pump 0.25 HP', 'nos', 2, '4,500.00']],
        ['Item', 'Description', 'UoM', 'Qty on hand', 'Rate'],
      ),
    );
    const priced = await post(`/api/v1/spares/stock/batches/${up.json().batchId}/load`, sup(), {
      mapping: { ...MAPPING, unitCost: 'Rate' },
    });
    expect(priced.json().counts).toEqual({ new: 0, changed: 1, same: 0, error: 0 });
    const ticket = await openTicket();
    const pump = await spare('CP-025');
    expect(pump.unitCost).toBeNull(); // a supervisor is not shown money
    // One pump was already used under its typed name, so one of the two is left.
    expect(pump.stockNow).toBe(1);
    const used = await post(`/api/v1/tickets/${ticket}/spares`, tech(), {
      spareId: pump.id,
      qty: 1,
    });
    expect(used.statusCode).toBe(200);
    await post(`/api/v1/tickets/${ticket}/close`, tech(), { kind: 'no_report', note: 'Pump' });
    const withMoney = (await get(url, f.tokens.head!)).json();
    expect(withMoney.hasCost).toBe(true);
    expect(withMoney.totals.cost).toBe(4500);
    expect((await get(url, sup())).json()).toMatchObject({
      hasCost: false,
      totals: { cost: null },
    });
    expect(
      (await get('/api/v1/spares/analysis?from=2026-12-31&to=2026-01-01', sup())).statusCode,
    ).toBe(422);
  });

  it('keeps one plant’s spares out of another’s', async () => {
    expect((await f.call('GET', '/api/v1/spares', f.tokens['b-admin']!)).json().counts.all).toBe(0);
    const bearing = await spare('B-6204');
    const other = await f.call('PATCH', `/api/v1/spares/${bearing.id}`, f.tokens['b-admin']!, {
      minQty: 1,
    });
    expect(other.statusCode).toBe(404);
  });
});
