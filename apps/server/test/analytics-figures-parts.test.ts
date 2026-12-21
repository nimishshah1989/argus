import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FiguresReply } from '@uptimo/shared/analytics';
import { HEAVY_FIGURES, unpackIds } from '@uptimo/shared/figures-parts';
import { startFixture, type Fixture } from './plant-settings-fixture.js';

// ADR 0262: the figures read in parts. The light part plus each heavy figure, put back together, is the whole reply;
// each part has its own tag; a part no one names is refused.

const FIGURES = '/api/v1/analytics/figures';
let f: Fixture;
beforeAll(async () => {
  f = await startFixture();
}, 180_000);
afterAll(async () => f.stop());

const read = (query = '', etag?: string) =>
  f.app.inject({
    method: 'GET',
    url: `${FIGURES}${query}`,
    headers: {
      host: 'plant-a.localhost',
      authorization: `Bearer ${f.tokens.head!}`,
      ...(etag ? { 'if-none-match': etag } : {}),
    },
  });

type Wire = FiguresReply & { idSets?: string[][] };
const body = (reply: { body: string }) => JSON.parse(reply.body) as Wire;
const byKey = (reply: Pick<FiguresReply, 'figures'>) =>
  Object.fromEntries(reply.figures.map((figure) => [figure.key, figure]));

describe('the figures read in parts', () => {
  it('is the whole reply once the light part and every heavy figure are put together', async () => {
    const whole = body(await read());
    expect(whole.idSets).toBeUndefined();
    const light = body(await read('?part=light'));
    for (const key of HEAVY_FIGURES) expect(light.figures.some((f) => f.key === key)).toBe(false);
    const parts = await Promise.all(
      HEAVY_FIGURES.map(async (key) => body(await read(`?part=${key}`))),
    );
    for (const [index, part] of parts.entries())
      expect(part.figures.map((figure) => figure.key)).toEqual([HEAVY_FIGURES[index]]);
    const together = [light, ...parts].flatMap((part) => unpackIds(part).figures);
    expect(byKey({ figures: together })).toEqual(byKey(whole));
    const { asOf, profile, rows, years } = light;
    expect({ asOf, profile, rows, years }).toEqual({
      asOf: whole.asOf,
      profile: whole.profile,
      rows: whole.rows,
      years: whole.years,
    });
  });

  it('carries the checklist count the header shows, and sends each list of ids once', async () => {
    const whole = body(await read());
    const light = body(await read('?part=light'));
    const checklist = whole.figures.find((figure) => figure.key === 'data-checklist');
    const items = (checklist?.value as { items?: unknown[] } | null)?.items;
    expect(light.checklistCount).toBe(checklist?.status === 'ready' ? (items?.length ?? 0) : null);
    const sets = (light.idSets ?? []).map((ids) => ids.join(','));
    expect(new Set(sets).size).toBe(sets.length);
    for (const figure of light.figures)
      if (figure.drill.set !== undefined) expect(figure.drill.ids).toEqual([]);
  });

  it('tags each part apart, and answers 304 for a part’s own tag', async () => {
    const whole = await read();
    const light = await read('?part=light');
    const log = await read('?part=breakdown-log');
    const tags = [whole, light, log].map((reply) => String(reply.headers.etag));
    expect(new Set(tags).size).toBe(3);
    expect((await read('?part=light', tags[1])).statusCode).toBe(304);
    expect((await read('?part=breakdown-log', tags[1])).statusCode).toBe(200);
  });

  it('sends no figure in the meta part, only the dates and the checklist count', async () => {
    const light = body(await read('?part=light'));
    const meta = body(await read('?part=meta'));
    expect(meta.figures).toEqual([]);
    expect(meta.checklistCount).toBe(light.checklistCount);
    expect([meta.asOf, meta.years]).toEqual([light.asOf, light.years]);
  });

  it('refuses a part it does not have', async () => {
    expect((await read('?part=dashboard')).statusCode).toBe(422);
  });
});
