import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Manual } from '@uptimo/shared';
import { runIngest } from '../src/modules/ai/manuals/ingest.js';
import { ReaderError, type PageReading, type Reader } from '../src/modules/ai/manuals/reader.js';
import { READ_QUEUE, runReadBatch } from '../src/modules/ai/manuals/reading-jobs.js';
import { renderPdf } from '../src/modules/reports/pdf.js';
import { A, startFixture, type Fixture } from './plant-settings-fixture.js';

/**
 * A page the reader cannot read in its time (1 Jan 2027: dense wiring pages timed out on every try and the manual
 * stopped half read). The same pages are asked for again in halves; a single page that still times out is kept as
 * not read, waiting for a check, and reading goes on. Made-up pages only.
 */
let f: Fixture;

const page = (n: number): PageReading => ({
  page: n,
  kind: 'scan',
  rotation: 0,
  confidence: 0.95,
  markdown: `WIRING ${n}\nThe coolant pump motor M${n} is fed from terminal block X${n} through overload relay K${n}, which trips when the pump draws too much current for longer than two seconds.`,
  second: `WIRING ${n} X${n} K${n}`,
  image: null,
  image_type: null,
});
const PAGES = [1, 2, 3, 4].map(page);
const SLOW = 3;
const asked: [number, number][] = [];

const reader: Reader = {
  async read(_pdf, first, last) {
    asked.push([first, last]);
    if (first <= SLOW && SLOW <= last) throw new ReaderError('slow', 'reader took too long');
    return {
      pages: PAGES.length,
      readings: PAGES.filter((p) => p.page >= first && p.page <= last),
    };
  },
  async embed(texts) {
    return { model: 'fake-embed', vectors: texts.map(() => Array.from({ length: 1024 }, () => 0)) };
  },
};

beforeAll(async () => {
  f = await startFixture();
}, 240_000);
afterAll(async () => {
  await f.stop();
});

describe('a page the reader cannot read in time', () => {
  it('is asked for alone, kept as not read, and reading goes on to the end', async () => {
    const scan = await renderPdf('<!doctype html><html><body><p>scan</p></body></html>');
    const res = await f.app.inject({
      method: 'POST',
      url: '/api/v1/manuals?title=Wiring&models=HMC%20500&kind=electrical',
      headers: {
        host: 'plant-a.localhost',
        'content-type': 'application/pdf',
        'x-file-name': encodeURIComponent('wiring.pdf'),
        authorization: `Bearer ${f.tokens.head!}`,
      },
      payload: scan,
    });
    expect(res.statusCode).toBe(201);
    const id = (res.json() as Manual).id;
    const deps = { pool: f.db.app, reader, boss: f.boss!, batch: 2 };
    const job = { tenantId: A, documentId: id };
    expect(await runIngest(f.db.app, job, deps)).toBe('reading');
    expect(await runReadBatch(deps, { ...job, first: 1 })).toBe('next');
    // Pages 3-4 take too long together: page 3 is asked for alone.
    expect(await runReadBatch(deps, { ...job, first: 3 })).toBe('next');
    // Alone it still takes too long: kept as not read, and page 4 comes next, one page at a time.
    expect(await runReadBatch(deps, { ...job, first: 3, size: 1 })).toBe('next');
    expect(await runReadBatch(deps, { ...job, first: 4, size: 1 })).toBe('ready');
    expect(asked).toEqual([
      [1, 2],
      [3, 4],
      [3, 3],
      [4, 4],
    ]);
    const sent = (await f.boss!.findJobs(READ_QUEUE, { data: { documentId: id } })).map(
      (j) => j.data,
    );
    expect(sent).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ first: 3, size: 1 }),
        expect.objectContaining({ first: 4, size: 1 }),
      ]),
    );

    const manual = (await f.call('GET', `/api/v1/manuals/${id}`, f.tokens.head!)).json() as Manual;
    expect(manual).toMatchObject({ status: 'ready', pagesRead: 4 });
    const pages = (await f.call('GET', `/api/v1/manuals/${id}/pages`, f.tokens.head!)).json() as {
      pages: { page: number; kind: string; confidence: number | null; status: string }[];
    };
    // Never skipped silently: page 3 is listed, not read (confidence 0), waiting for a person.
    expect(pages.pages.find((p) => p.page === 3)).toMatchObject({
      kind: 'scan',
      confidence: 0,
      status: 'check',
    });
    expect(pages.pages.map((p) => p.page)).toEqual([1, 2, 3, 4]);
  });
});
