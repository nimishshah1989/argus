import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Manual } from '@uptimo/shared';
import { runIngest } from '../src/modules/ai/manuals/ingest.js';
import type { PageReading, Reader } from '../src/modules/ai/manuals/reader.js';
import { runEmbed, runReadBatch } from '../src/modules/ai/manuals/reading-jobs.js';
import { renderPdf } from '../src/modules/reports/pdf.js';
import { A, M_FREE, startFixture, type Fixture, type Res } from './plant-settings-fixture.js';

/**
 * The manual library (ADR 0166): a scanned manual read through the reader service, page by page, then searched by
 * code and by words. The reader is a fake that returns made-up pages; no real manual text is in this file.
 */
let f: Fixture;
let scan: Buffer;
let manualId = '';

const PICTURE = Buffer.from('RIFF0000WEBPVP8 fake picture').toString('base64');
const PAGES: PageReading[] = [
  {
    page: 1,
    kind: 'scan',
    rotation: 0,
    confidence: 0.92,
    markdown:
      'PALLET CHANGER ALARMS\n| 2105 PALLET CLAMP FAULT (A4.2) | Clamp switch X7.4 not made | Clean and check the clamp switch |',
    second: 'PALLET CHANGER ALARMS\n2105 PALLET CLAMP FAULT (A4.2) X7.4',
    image: PICTURE,
    image_type: 'image/webp',
  },
  {
    page: 2,
    kind: 'scan',
    rotation: 180,
    confidence: 0.9,
    markdown: 'KEEP RELAYS\nTo disable the door interlock, set keep relay K9 bit 3 to 1.',
    second: 'KEEP RELAYS To disable the door interlock',
    image: PICTURE,
    image_type: 'image/webp',
  },
  {
    page: 3,
    kind: 'scan',
    rotation: 0,
    confidence: 0.4,
    markdown:
      'SPINDLE\nThe spindle coolant pump runs from motor M3. Check the coolant level every week.',
    second: null,
    image: null,
    image_type: null,
  },
];

const reader: Reader = {
  async read(_pdf, first, last) {
    return {
      pages: PAGES.length,
      readings: PAGES.filter((p) => p.page >= first && p.page <= last),
    };
  },
  async embed(texts) {
    return {
      model: 'fake-embed',
      vectors: texts.map((t) =>
        Array.from({ length: 1024 }, (_, i) => (i === t.length % 1024 ? 1 : 0)),
      ),
    };
  },
};

function get(url: string, token: string): Promise<Res> {
  return f.call('GET', url, token);
}

beforeAll(async () => {
  f = await startFixture();
  scan = await renderPdf(
    '<!doctype html><html><body><div style="height:200px;border:1px solid"></div></body></html>',
  );
  await f.admin.query("UPDATE machine SET make = 'Acme', model = 'HMC 500' WHERE id = $1", [
    M_FREE,
  ]);
}, 240_000);
afterAll(async () => {
  await f.stop();
});

describe('reading a scanned manual', () => {
  it('queues the reader for a scan, stores every page with its check, and cuts code rows', async () => {
    const res = await f.app.inject({
      method: 'POST',
      url: '/api/v1/manuals?title=HMC%20troubleshooting&models=HMC%20500,HMC%20630&kind=troubleshooting',
      headers: {
        host: 'plant-a.localhost',
        'content-type': 'application/pdf',
        'x-file-name': encodeURIComponent('hmc.pdf'),
        authorization: `Bearer ${f.tokens.head!}`,
      },
      payload: scan,
    });
    expect(res.statusCode).toBe(201);
    manualId = (res.json() as Manual).id;
    const deps = { pool: f.db.app, reader, boss: f.boss!, batch: 2 };
    expect(await runIngest(f.db.app, { tenantId: A, documentId: manualId }, deps)).toBe('reading');
    expect(await runReadBatch(deps, { tenantId: A, documentId: manualId, first: 1 })).toBe('next');
    expect(await runReadBatch(deps, { tenantId: A, documentId: manualId, first: 3 })).toBe('ready');
    expect(await runEmbed(deps, { tenantId: A, documentId: manualId })).toBeGreaterThan(0);
    const read = (await get(`/api/v1/manuals/${manualId}`, f.tokens.head!)).json() as Manual;
    expect(read).toMatchObject({
      status: 'ready',
      kind: 'troubleshooting',
      models: ['HMC500', 'HMC630'],
      pagesRead: 3,
      codeRows: 1,
      meaningSearch: true,
    });
    expect(read.withheld).toBeGreaterThan(0);
    // Page 3 was read weakly: a person checks it against its picture.
    expect(read.pagesToCheck).toBe(1);
    // Each alarm row gets its repair card (ADR 0167), unchecked; passages get none.
    const cards = (
      await f.admin.query(
        `SELECT kind, card->>'code' AS code, card_status FROM document_chunk
          WHERE document_id = $1 AND (kind = 'alarm' OR card IS NOT NULL) ORDER BY seq`,
        [manualId],
      )
    ).rows;
    expect(cards).toEqual([{ kind: 'alarm', code: '2105', card_status: 'read' }]);
  });
});

describe('searching the manuals of a machine', () => {
  it('finds an alarm by its code, first, with its page picture', async () => {
    const res = await get(
      `/api/v1/machines/${M_FREE}/manual-search?q=2105%20aaya`,
      f.tokens.technician!,
    );
    expect(res.statusCode).toBe(200);
    const body = res.json();
    expect(body.found).toBe(true);
    expect(body.hits[0]).toMatchObject({ kind: 'alarm', code: '2105', page: 1, picture: true });
  });

  it('finds by words, and never shows a withheld row', async () => {
    const coolant = (
      await get(`/api/v1/machines/${M_FREE}/manual-search?q=coolant%20pump`, f.tokens.technician!)
    ).json();
    expect(coolant.hits.some((h: { page: number }) => h.page === 3)).toBe(true);
    const door = (
      await get(
        `/api/v1/machines/${M_FREE}/manual-search?q=disable%20door%20interlock`,
        f.tokens.technician!,
      )
    ).json();
    expect(door.hits.every((h: { page: number }) => h.page !== 2)).toBe(true);
  });

  it('keeps a withheld page picture from a technician but lets the manager see it', async () => {
    expect(
      (await get(`/api/v1/manuals/${manualId}/pages/1/picture`, f.tokens.technician!)).statusCode,
    ).toBe(200);
    expect(
      (await get(`/api/v1/manuals/${manualId}/pages/2/picture`, f.tokens.technician!)).statusCode,
    ).toBe(403);
    expect(
      (await get(`/api/v1/manuals/${manualId}/pages/2/picture`, f.tokens.head!)).statusCode,
    ).toBe(200);
    expect(
      (await get(`/api/v1/manuals/${manualId}/pages/3/picture`, f.tokens.head!)).statusCode,
    ).toBe(404);
  });
});

describe('looking after a manual', () => {
  it('lists pages and withheld rows to the manager only', async () => {
    expect((await get(`/api/v1/manuals/${manualId}/pages`, f.tokens.technician!)).statusCode).toBe(
      403,
    );
    const pages = (await get(`/api/v1/manuals/${manualId}/pages`, f.tokens.head!)).json();
    expect(pages.pages.map((p: { status: string }) => p.status)).toEqual(['ok', 'ok', 'check']);
    const withheld = (await get(`/api/v1/manuals/${manualId}/withheld`, f.tokens.head!)).json();
    expect(withheld.rows.length).toBeGreaterThan(0);
    expect(withheld.rows.every((r: { page: number }) => r.page === 2)).toBe(true);
  });

  it('takes a checked page with corrected text, and word pairs', async () => {
    const checked = await f.call(
      'PUT',
      `/api/v1/manuals/${manualId}/pages/3/check`,
      f.tokens.head!,
      {
        text: 'SPINDLE\nThe spindle coolant pump runs from motor M3. Check the coolant level every shift.',
      },
    );
    expect(checked.statusCode).toBeLessThan(300);
    const patched = await f.call('PATCH', `/api/v1/manuals/${manualId}`, f.tokens.head!, {
      words: { 'coolant pump': 'coolant motor' },
    });
    expect(patched.statusCode).toBe(200);
    const read = (await get(`/api/v1/manuals/${manualId}`, f.tokens.head!)).json() as Manual;
    expect(read.pagesToCheck).toBe(0);
    const found = (
      await get(`/api/v1/machines/${M_FREE}/manual-search?q=coolant%20motor`, f.tokens.technician!)
    ).json();
    expect(found.hits.some((h: { page: number }) => h.page === 3)).toBe(true);
  });
});

describe('checking a repair card (ADR 0167)', () => {
  const STEP = { power: 'locked_out', role: 'fitter', hazard: 'Pinch point at the clamp' };
  const cardId = async (): Promise<string> =>
    (
      await f.admin.query(
        `SELECT id FROM document_chunk WHERE document_id = $1 AND card IS NOT NULL ORDER BY seq`,
        [manualId],
      )
    ).rows[0].id as string;

  it('shows a card whole to a manager only', async () => {
    const id = await cardId();
    expect((await get(`/api/v1/manual-cards/${id}`, f.tokens.technician!)).statusCode).toBe(403);
    const res = await get(`/api/v1/manual-cards/${id}`, f.tokens.head!);
    expect(res.statusCode).toBe(200);
    expect(res.json()).toMatchObject({ status: 'read', blocked: [], card: { code: '2105' } });
  });

  it('refuses a check that does not match the steps or names an unknown machine', async () => {
    const id = await cardId();
    const card = (await get(`/api/v1/manual-cards/${id}`, f.tokens.head!)).json();
    const steps = card.card.steps.map(() => STEP);
    const extra = await f.call('PUT', `/api/v1/manual-cards/${id}/check`, f.tokens.head!, {
      steps: [...steps, STEP],
      machineIds: [M_FREE],
    });
    expect(extra.statusCode).toBe(400);
    const unknown = await f.call('PUT', `/api/v1/manual-cards/${id}/check`, f.tokens.head!, {
      steps,
      machineIds: ['00000000-0000-4000-8000-0000000000ff'],
    });
    expect(unknown.statusCode).toBe(400);
    expect((await get(`/api/v1/manual-cards/${id}`, f.tokens.head!)).json().status).toBe('read');
  });

  it('checks a card for a machine, and keeps the check when the rows are cut again', async () => {
    const id = await cardId();
    const card = (await get(`/api/v1/manual-cards/${id}`, f.tokens.head!)).json();
    const res = await f.call('PUT', `/api/v1/manual-cards/${id}/check`, f.tokens.head!, {
      steps: card.card.steps.map(() => STEP),
      machineIds: [M_FREE],
    });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toMatchObject({ status: 'checked', machineIds: [M_FREE] });
    const words = (await get(`/api/v1/manuals/${manualId}`, f.tokens.head!)).json().words;
    const patched = await f.call('PATCH', `/api/v1/manuals/${manualId}`, f.tokens.head!, {
      words,
    });
    expect(patched.statusCode).toBe(200);
    const after = (await get(`/api/v1/manual-cards/${await cardId()}`, f.tokens.head!)).json();
    expect(after).toMatchObject({
      status: 'checked',
      machineIds: [M_FREE],
      card: { code: '2105' },
    });
  });
});
