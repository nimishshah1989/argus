import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Manual } from '@uptimo/shared';
import { runIngest } from '../src/modules/ai/manuals/ingest.js';
import { startReadAgain } from '../src/modules/ai/manuals/read-again.js';
import { ReaderError, type PageReading, type Reader } from '../src/modules/ai/manuals/reader.js';
import { runReadBatch } from '../src/modules/ai/manuals/reading-jobs.js';
import { renderPdf } from '../src/modules/reports/pdf.js';
import { A, startFixture, type Fixture } from './plant-settings-fixture.js';

/**
 * Reading a manual again (ADR 0473): the pages go through the reader once more, so a better second reader can clear
 * the codes it was unsure of, while the plant's words, the pages a person checked, the rows hidden from mechanics and
 * the repair cards a person checked all stay. Mechanics keep the manual while it is read. Made-up pages only.
 */
let f: Fixture;
let id = '';

const ALARM =
  '| 3100 GRIPPER SENSOR ERROR (A7.4) | Cause(s): GRIPPER SENSOR ERROR Troubleshooting: 1.Check gripper middle and gripper left same time "1" X21.0=X21.4=1 2.Check gripper in and out same time "1" X22.6=X23.0=1 |';
const page = (n: number, second: string | null): PageReading => ({
  page: n,
  kind: 'scan',
  rotation: 0,
  confidence: 0.95,
  markdown:
    n === 2
      ? `MAGAZINE ALARMS\n${ALARM}`
      : `COOLANT ${n}\nThe coolant pump motor M${n} is fed from terminal block X${n}.1 through overload relay K${n}.`,
  second,
  image: null,
  image_type: null,
});
// First reading: the second reader missed the alarm number on page 2, so its card is blocked as unsure.
const FIRST = [
  page(1, 'COOLANT 1 M1 X1.1 K1'),
  page(2, 'MAGAZINE ALARMS GRIPPER SENSOR ERROR A7.4 X21.0 X21.4 X22.6 X23.0'),
  page(3, 'COOLANT 3 M3 X3.1 K3'),
];
// Second reading: the better second reader sees it.
const AGAIN = [
  {
    ...page(1, 'COOLANT 1 M1 X1.1 K1'),
    markdown: 'COOLANT 1\nA new reading of page 1 that must not be kept.',
  },
  page(2, 'MAGAZINE ALARMS 3100 GRIPPER SENSOR ERROR A7.4 X21.0 X21.4 X22.6 X23.0'),
  page(3, 'COOLANT 3 M3 X3.1 K3'),
];

let pages = FIRST;
let slow = 0;
const reader: Reader = {
  async read(_pdf, first, last) {
    if (slow >= first && slow <= last) throw new ReaderError('slow', 'reader took too long');
    return {
      pages: pages.length,
      readings: pages.filter((p) => p.page >= first && p.page <= last),
    };
  },
  async embed(texts) {
    return { model: 'fake-embed', vectors: texts.map(() => Array.from({ length: 1024 }, () => 0)) };
  },
};

const deps = () => ({ pool: f.db.app, reader, boss: f.boss!, batch: 3 });
const job = () => ({ tenantId: A, documentId: id });
const manual = async (): Promise<Manual> =>
  (await f.call('GET', `/api/v1/manuals/${id}`, f.tokens.head!)).json() as Manual;
const card3100 = async () =>
  (
    await f.admin.query(
      `SELECT card_status, card_blocked FROM document_chunk WHERE document_id = $1 AND code = '3100'`,
      [id],
    )
  ).rows[0] as { card_status: string; card_blocked: string[] };

beforeAll(async () => {
  f = await startFixture();
  const scan = await renderPdf('<!doctype html><html><body><p>scan</p></body></html>');
  const res = await f.app.inject({
    method: 'POST',
    url: '/api/v1/manuals?title=Magazine&models=HMC%20500&kind=troubleshooting',
    headers: {
      host: 'plant-a.localhost',
      'content-type': 'application/pdf',
      'x-file-name': encodeURIComponent('magazine.pdf'),
      authorization: `Bearer ${f.tokens.head!}`,
    },
    payload: scan,
  });
  id = (res.json() as Manual).id;
  expect(await runIngest(f.db.app, job(), deps())).toBe('reading');
  expect(await runReadBatch(deps(), { ...job(), first: 1 })).toBe('ready');
  // A row hidden from mechanics by a person, the plant's words, and a page a person typed in by hand.
  const row = (
    await f.admin.query(
      `SELECT id FROM document_chunk WHERE document_id = $1 AND page = 1 ORDER BY seq LIMIT 1`,
      [id],
    )
  ).rows[0].id as string;
  await f.call('PUT', `/api/v1/manual-rows/${row}`, f.tokens.head!, { withheld: true });
  await f.call('PATCH', `/api/v1/manuals/${id}`, f.tokens.head!, {
    words: { 'coolant pump': 'coolant motor' },
  });
  await f.call('PUT', `/api/v1/manuals/${id}/pages/3/check`, f.tokens.head!, {
    text: 'COOLANT 3\nTyped by the maintenance head: the coolant pump motor M3 is fed from X3.1.',
  });
}, 240_000);
afterAll(async () => {
  await f.stop();
});

describe('reading a manual again', () => {
  it('starts from a first reading whose alarm card is blocked as unsure', async () => {
    expect(await card3100()).toEqual({ card_status: 'blocked', card_blocked: ['codes_unsure'] });
    expect((await manual()).readingAgain).toBe(false);
  });

  it('refuses a technician, an unknown manual, and a server whose reader is off', async () => {
    expect(
      (await f.call('POST', `/api/v1/manuals/${id}/read-again`, f.tokens.technician!)).statusCode,
    ).toBe(403);
    expect(
      (
        await f.call(
          'POST',
          '/api/v1/manuals/00000000-0000-4000-8000-0000000000ff/read-again',
          f.tokens.head!,
        )
      ).statusCode,
    ).toBe(404);
    // The test server runs without a reader (no READER_URL): nothing would read the pages, so nothing is queued.
    const off = await f.call('POST', `/api/v1/manuals/${id}/read-again`, f.tokens.head!);
    expect(off.statusCode).toBe(409);
    expect((await manual()).readingAgain).toBe(false);
  });

  it('keeps the manual for mechanics while its pages are read, and refuses a second start', async () => {
    expect(await startReadAgain({ pool: f.db.app, boss: f.boss! }, job())).toBe('started');
    const m = await manual();
    expect(m).toMatchObject({ status: 'ready', readingAgain: true, pagesRead: 0, pages: 3 });
    expect(await card3100()).toMatchObject({ card_status: 'blocked' });
    const rows = await f.admin.query(
      'SELECT count(*)::int AS n FROM document_chunk WHERE document_id = $1',
      [id],
    );
    expect(rows.rows[0].n).toBeGreaterThan(0);
    expect(await startReadAgain({ pool: f.db.app, boss: f.boss! }, job())).toBe('busy');
  });

  it('keeps a page the reader cannot read in time as it was read before', async () => {
    pages = AGAIN;
    slow = 1;
    const d = { ...deps(), batch: 1 };
    expect(await runReadBatch(d, { ...job(), first: 1, size: 1, again: true })).toBe('next');
    slow = 0;
    const body = (
      await f.admin.query(`SELECT body FROM document_page WHERE document_id = $1 AND page = 1`, [
        id,
      ])
    ).rows[0].body as string;
    expect(body).toBe(FIRST[0]!.markdown);
    expect((await manual()).pagesRead).toBe(1);
  });

  it('reads the rest, clears the unsure code, and keeps words, checked pages and a hidden row', async () => {
    const d = { ...deps(), batch: 2 };
    expect(await runReadBatch(d, { ...job(), first: 2, again: true })).toBe('ready');
    const m = await manual();
    expect(m).toMatchObject({ status: 'ready', readingAgain: false, pagesRead: 3 });
    expect(m.words).toEqual({ 'coolant pump': 'coolant motor' });
    expect(await card3100()).toEqual({ card_status: 'read', card_blocked: [] });
    const typed = (
      await f.admin.query(
        `SELECT body, status, checked_by_login_id FROM document_page WHERE document_id = $1 AND page = 3`,
        [id],
      )
    ).rows[0];
    expect(typed.body).toMatch(/Typed by the maintenance head/);
    expect(typed.status).toBe('checked');
    expect(typed.checked_by_login_id).not.toBeNull();
    const unsure = (
      await f.admin.query(`SELECT unsure FROM document_page WHERE document_id = $1 AND page = 2`, [
        id,
      ])
    ).rows[0].unsure as string[];
    expect(unsure).toEqual([]);
    const hidden = await f.admin.query(
      `SELECT count(*)::int AS n FROM document_chunk WHERE document_id = $1 AND page = 1 AND restricted`,
      [id],
    );
    expect(hidden.rows[0].n).toBeGreaterThan(0);
  });

  it('ends a reading again the reader refuses as a whole, re-cutting from the pages read so far', async () => {
    expect(await startReadAgain({ pool: f.db.app, boss: f.boss! }, job())).toBe('started');
    const refusing: Reader = {
      ...reader,
      async read() {
        throw new ReaderError('unreadable', 'not a PDF the reader can open');
      },
    };
    const out = await runReadBatch(
      { ...deps(), reader: refusing },
      { ...job(), first: 1, again: true },
    );
    expect(out).toBe('ready');
    const m = await manual();
    expect(m).toMatchObject({ status: 'ready', readingAgain: false, pagesRead: 3 });
    expect(await card3100()).toEqual({ card_status: 'read', card_blocked: [] });
  });

  it('offers a reading again only on a manual with stored pages', async () => {
    expect((await manual()).scanned).toBe(true);
  });

  it('can be started again once the reading has finished', async () => {
    expect(await startReadAgain({ pool: f.db.app, boss: f.boss! }, job())).toBe('started');
  });
});
