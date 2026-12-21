import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { withTenant } from '../src/kernel/index.js';
import { forgetFiguresBodies } from '../src/modules/analytics/figures-body.js';
import { warmServedRun } from '../src/modules/analytics/served.js';
import { plantToday } from '../src/modules/plant/index.js';
import { A, M_USED, startFixture, type Fixture } from './plant-settings-fixture.js';

// A figures read is written once per kept run and reader kind, and tagged: the browser asks again with the tag and
// gets a 304 while the run is the same. A new run, another reader kind or a renamed person never gets the old reply.

const FIGURES = '/api/v1/analytics/figures';
let f: Fixture;
beforeAll(async () => {
  f = await startFixture();
}, 180_000);
afterAll(async () => f.stop());

const read = (token: string, etag?: string, query = '') =>
  f.app.inject({
    method: 'GET',
    url: `${FIGURES}${query}`,
    headers: {
      host: 'plant-a.localhost',
      authorization: `Bearer ${token}`,
      ...(etag ? { 'if-none-match': etag } : {}),
    },
  });

const rebuild = async () => {
  const asOf = await withTenant(f.db.app, A, (tx) => plantToday(tx, A));
  await warmServedRun(f.db.app, { tenantId: A, asOf });
};

describe('the figures read’s tag', () => {
  it('answers 304 with no body for the tag it gave, and the same bytes from memory as from the database', async () => {
    const cold = await read(f.tokens.head!);
    expect(cold.statusCode).toBe(200);
    expect(cold.headers['cache-control']).toBe('private, no-cache');
    expect(cold.headers['content-type']).toMatch(/^application\/json/);
    const warm = await read(f.tokens.head!);
    const etag = String(warm.headers.etag);
    expect(etag).toMatch(/^W\/"/);
    expect(JSON.parse(warm.body)).toEqual(JSON.parse(cold.body));
    forgetFiguresBodies();
    const fromDb = await read(f.tokens.head!);
    expect(fromDb.body).toBe(warm.body);
    expect(fromDb.headers.etag).toBe(etag);
    const again = await read(f.tokens.head!, etag);
    expect(again.statusCode).toBe(304);
    expect(again.body).toBe('');
    expect(again.headers.etag).toBe(etag);
  });

  it('gives a reader without the money right its own reply and tag', async () => {
    const head = await read(f.tokens.head!);
    const supervisor = await read(f.tokens.supervisor!);
    expect(supervisor.statusCode).toBe(200);
    expect(supervisor.headers.etag).not.toBe(head.headers.etag);
    expect(supervisor.body).not.toBe(head.body);
    expect((await read(f.tokens.supervisor!, String(head.headers.etag))).statusCode).toBe(200);
  });

  it('moves the tag when a new run is kept, and serves the new run', async () => {
    const before = await read(f.tokens.head!);
    await f.admin.query(
      `INSERT INTO ticket (tenant_id, ref, kind, status, machine_id, problem, reported_at, closed_at, raised_channel, severity)
       VALUES ($1, 'BD-9201', 'stopped', 'closed', $2, 'Coolant pump seized', now() - interval '3 hours', now(), 'floor', 'S3')`,
      [A, M_USED],
    );
    await rebuild();
    const after = await read(f.tokens.head!, String(before.headers.etag));
    expect(after.statusCode).toBe(200);
    expect(after.headers.etag).not.toBe(before.headers.etag);
    forgetFiguresBodies();
    expect((await read(f.tokens.head!)).body).toBe(after.body);
  });

  it('moves the tag when a person is renamed, without a new run', async () => {
    const before = await read(f.tokens.head!);
    await f.admin.query(`UPDATE person SET name = name || ' Renamed' WHERE tenant_id = $1`, [A]);
    const after = await read(f.tokens.head!, String(before.headers.etag));
    expect(after.statusCode).toBe(200);
    expect(after.headers.etag).not.toBe(before.headers.etag);
  });

  it('keeps each year choice apart', async () => {
    const all = await read(f.tokens.head!, undefined, '?years=all');
    expect(all.statusCode).toBe(200);
    const plain = await read(f.tokens.head!);
    expect(
      (await read(f.tokens.head!, String(plain.headers.etag), '?years=all')).statusCode,
    ).not.toBe(304);
  });
});
