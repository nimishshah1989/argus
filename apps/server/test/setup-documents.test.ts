import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { AiSuggestPayload, SetupDocumentResult, SetupProgress } from '@uptimo/shared';
import { aiConfigFromEnv, createFakeProvider, type AiFeatures } from '../src/modules/ai/index.js';
import { runSuggest, type AiRuntime } from '../src/modules/ai/suggest.js';
import { setupReadFeature } from '../src/modules/imports/index.js';
import { groundRows } from '../src/modules/imports/setup/document.js';
import { renderPdf } from '../src/modules/reports/pdf.js';
import { B, startFixture, type Fixture, type Res } from './plant-settings-fixture.js';

/**
 * Reading a setup list out of a PDF (ADR 0136). Every name and number is invented. The provider is the fake one,
 * given the answer a model would give; what is tested is everything around it: the locks, what is sent, what is
 * kept of the answer, and that the rows end in the ordinary preview.
 */
let f: Fixture;
let pdf: Buffer;
let scan: Buffer;
const admin = () => f.tokens['b-admin']!;
const KEY = 'ANTHROPIC_API_KEY';

const page = (body: string) => `<!doctype html><html><body>${body}</body></html>`;

beforeAll(async () => {
  f = await startFixture();
  pdf = await renderPdf(
    page(
      `<h1>Machine list</h1><p>Checked by Test Fitter Zed.</p>
       <table><tr><th>Code</th><th>Type</th><th>Make</th><th>Year</th></tr>
       <tr><td>TW-PDF-1</td><td>Lathe</td><td>Acme Tools</td><td>2019</td></tr>
       <tr><td>TW-PDF-2</td><td>Compressor</td><td>Airwell</td><td>2021</td></tr></table>`,
    ),
  );
  scan = await renderPdf(page('<div style="height:200px;border:1px solid"></div>'));
  await f.admin.query(
    "INSERT INTO person (tenant_id, name, team) VALUES ($1, 'Test Fitter Zed', 'maintenance')",
    [B],
  );
}, 240_000);
afterAll(async () => {
  delete process.env[KEY];
  await f.stop();
});

function send(step: string, bytes: Buffer, token = admin()): Promise<Res> {
  return f.app.inject({
    method: 'POST',
    url: `/api/v1/setup/${step}/document`,
    headers: {
      host: 'plant-b.localhost',
      'content-type': 'application/pdf',
      'x-file-name': encodeURIComponent('machine list.pdf'),
      authorization: `Bearer ${token}`,
    },
    payload: bytes,
  });
}
const result = async (id: string) => f.call('GET', `/api/v1/setup/documents/${id}`, admin());
const reading = async () =>
  ((await f.call('GET', '/api/v1/setup', admin())).json() as SetupProgress).documents;

const consent = () =>
  f.admin.query('INSERT INTO setting (tenant_id, key, value) VALUES ($1, $2, $3)', [
    B,
    'ai.consent',
    JSON.stringify({
      status: 'granted',
      signedOn: '2026-11-01',
      fileId: randomUUID(),
      wordingVersion: 'v1',
      recordedByLoginId: randomUUID(),
    }),
  ]);

/** Runs the queued reading with the answer given, as the worker would. */
async function read(documentId: string, answer: unknown) {
  const provider = createFakeProvider([{ output: answer }]);
  const payload: AiSuggestPayload = {
    v: 1,
    tenantId: B,
    feature: 'setup_read',
    subjectType: 'import_batch',
    subjectId: documentId,
    promptVersion: setupReadFeature.promptVersion,
  };
  const runtime: AiRuntime = {
    pool: f.db.app,
    boss: f.boss!,
    config: { ...aiConfigFromEnv({}), apiKey: 'placeholder', model: 'fake' },
    provider,
    features: { setup_read: setupReadFeature } as AiFeatures,
    now: () => new Date(),
    log: () => undefined,
  };
  return { outcome: await runSuggest(payload, runtime), provider };
}

describe('the locks', () => {
  it('is off without an AI key, and says so: the test provider must never invent a row', async () => {
    delete process.env[KEY];
    expect(await reading()).toEqual({
      available: false,
      reason: 'Reading documents is off: this server has no AI key.',
    });
    const res = await send('machines', pdf);
    expect(res.statusCode).toBe(409);
  });

  it('is off until the plant has recorded its consent for AI', async () => {
    process.env[KEY] = 'placeholder';
    expect((await reading()).reason).toBe(
      'Reading documents is off: this plant has not recorded its consent for AI.',
    );
    expect((await send('machines', pdf)).statusCode).toBe(409);
    await consent();
    expect(await reading()).toEqual({ available: true, reason: null });
  });

  it('is the admin’s alone, never reads people, and refuses what is not a readable PDF', async () => {
    expect((await send('machines', pdf, f.tokens['b-supervisor'] ?? 'x')).statusCode).not.toBe(200);
    expect((await send('people', pdf)).statusCode).toBe(404);
    const text = await send('machines', Buffer.from('Machine code\nTW-1\n'));
    expect(text.statusCode).toBe(422);
    expect(text.json().error.message).toBe('Choose a PDF file.');
    const pictures = await send('machines', scan);
    expect(pictures.statusCode).toBe(422);
    expect(pictures.json().error.message).toContain('a scan');
  });
});

describe('a machine list in a PDF', () => {
  it('is sent as text without names, comes back checked against its page, and loads like a file', async () => {
    const sent = await send('machines', pdf);
    expect(sent.statusCode, sent.body).toBe(200);
    const { documentId, pages } = sent.json() as { documentId: string; pages: number };
    expect(pages).toBe(1);
    const queued = await f.admin.query(
      "SELECT 1 FROM pgboss.job WHERE name = 'ai.suggest' AND data->>'subjectId' = $1",
      [documentId],
    );
    expect(queued.rows).toHaveLength(1);
    expect(((await result(documentId)).json() as SetupDocumentResult).status).toBe('reading');

    const { outcome, provider } = await read(documentId, {
      rows: [
        {
          page: 1,
          cells: [
            { column: 'Machine code', value: 'TW-PDF-1' },
            { column: 'Machine type', value: 'Lathe' },
            { column: 'Make', value: 'Acme Tools' },
            { column: 'Year', value: '2019' },
            // Not on the page: made up by the reader.
            { column: 'Model', value: 'ZX-900' },
          ],
        },
        {
          page: 1,
          cells: [
            { column: 'Machine code', value: 'TW-PDF-2' },
            { column: 'Make', value: '[PERSON_1]' },
            // Not a column of the template.
            { column: 'Colour', value: 'Airwell' },
          ],
        },
        // A page the document does not have.
        { page: 7, cells: [{ column: 'Machine code', value: 'TW-PDF-1' }] },
      ],
    });
    expect(outcome).toBe('ok');
    const sentText = JSON.stringify(provider.calls[0]!.input);
    expect(sentText).toContain('TW-PDF-1');
    expect(sentText).not.toContain('Zed');
    expect(provider.calls[0]).toMatchObject({ maxOutputTokens: 4096, timeoutMs: 75_000 });

    const ready = (await result(documentId)).json() as SetupDocumentResult;
    expect(ready).toMatchObject({ status: 'ready', problem: null, dropped: 4 });
    expect(ready.preview!.fileName).toBe('machine list.pdf');
    expect(ready.preview!.rows.map((r) => [r.label, r.state, r.page, r.cells])).toEqual([
      [
        'TW-PDF-1',
        'new',
        1,
        { 'Machine code': 'TW-PDF-1', 'Machine type': 'Lathe', Make: 'Acme Tools', Year: '2019' },
      ],
      ['TW-PDF-2', 'new', 1, { 'Machine code': 'TW-PDF-2' }],
    ]);
    // Nothing is saved by reading; the rows load through the ordinary Load.
    const before = await f.call('GET', '/api/v1/machines', admin());
    expect(JSON.stringify(before.json())).not.toContain('TW-PDF-1');
    const applied = await f.call(
      'POST',
      `/api/v1/setup/batches/${ready.preview!.batchId}/apply`,
      admin(),
    );
    expect(applied.json().counts).toEqual({ new: 2, change: 0, same: 0, error: 0 });
    const after = await f.call('GET', '/api/v1/machines', admin());
    expect(JSON.stringify(after.json())).toContain('TW-PDF-1');

    // Read once: the page text is gone, and the document cannot be asked for again.
    expect((await result(documentId)).statusCode).toBe(409);
    const kept = await f.admin.query('SELECT payload FROM import_row WHERE batch_id = $1', [
      documentId,
    ]);
    expect(kept.rows).toEqual([{ payload: {} }]);
  }, 60_000);

  it('says so when the reader finds no such list, and saves nothing', async () => {
    const { documentId } = (await send('shifts', pdf)).json() as { documentId: string };
    expect((await read(documentId, { rows: [] })).outcome).toBe('ok');
    const none = (await result(documentId)).json() as SetupDocumentResult;
    expect(none.status).toBe('failed');
    expect(none.problem).toContain('No shifts list was found in this document');
    expect(none.preview).toBeNull();
  });
});

describe('checking an answer against the page', () => {
  it('ignores spacing and letter case, and keeps the first value of a column', () => {
    const pages = [{ page: 2, text: 'Code  TW - 01\nMake: ACME\ntools' }];
    const answer = {
      rows: [
        {
          page: 2,
          cells: [
            { column: 'machine code', value: 'TW-01' },
            { column: 'Make', value: 'Acme Tools' },
            { column: 'Make', value: 'Acme' },
          ],
        },
      ],
    };
    expect(groundRows(answer, 'machines', pages)).toEqual({
      output: {
        rows: [{ page: 2, cells: { 'Machine code': 'TW-01', Make: 'Acme Tools' } }],
        dropped: 1,
      },
      dropped: 1,
    });
  });

  it('keeps whole words only, never what the redactor left, and compares Gujarati as written', () => {
    const pages = [{ page: 1, text: 'TW-42 Lathe at [PLANT] plant\nકોમ્પ્રેસર Airwell' }];
    const cell = (value: string) => ({ page: 1, cells: [{ column: 'Machine code', value }] });
    const kept = (value: string) =>
      groundRows({ rows: [cell(value)] }, 'machines', pages).dropped === 0;
    expect(kept('TW-42')).toBe(true);
    expect(kept('tw 42')).toBe(true);
    // A cut code is not on the page, and neither is a word found only inside another.
    expect(kept('TW-4')).toBe(false);
    expect(kept('Lath')).toBe(false);
    expect(kept('[PLANT]')).toBe(false);
    expect(kept('કોમ્પ્રેસર')).toBe(true);
    // The same consonants with other vowel signs is another word.
    expect(kept('કમપરસર')).toBe(false);
  });
});
