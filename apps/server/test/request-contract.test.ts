import type { Pool } from 'pg';
import type { PgBoss } from 'pg-boss';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildApp } from '../src/app.js';
import { routeTable } from '../src/kernel/index.js';

type App = Awaited<ReturnType<typeof buildApp>>;

const pool = { query: async () => ({ rows: [], rowCount: 0 }) } as unknown as Pool;
const WRITES = new Set(['POST', 'PUT', 'PATCH']);

describe('request contract', () => {
  let app: App;
  beforeAll(async () => {
    app = await buildApp({
      pool,
      logger: false,
      jobBoss: { getQueue: async () => ({}) } as unknown as PgBoss,
    });
    await app.ready();
  });
  afterAll(() => app.close());

  it('names what every write route reads, so the API description has its body', () => {
    const silent = routeTable(app)
      .filter((r) => WRITES.has(r.method) && !r.contract)
      .map((r) => `${r.method} ${r.url}`);
    expect(silent).toEqual([]);
  });

  it('gives an upload route content types and no JSON body', () => {
    const uploads = routeTable(app).filter((r) => r.contract?.upload);
    expect(uploads.length).toBeGreaterThan(0);
    for (const r of uploads) {
      expect(r.contract?.body, `${r.method} ${r.url}`).toBeUndefined();
      expect(r.contract?.upload?.length, `${r.method} ${r.url}`).toBeGreaterThan(0);
    }
  });
});
