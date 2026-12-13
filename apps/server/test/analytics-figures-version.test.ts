import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { withTenant } from '../src/kernel/index.js';
import { warmServedRun } from '../src/modules/analytics/served.js';
import { FIGURES_VERSION_HEADER } from '../src/modules/analytics/version-head.js';
import { plantToday } from '../src/modules/plant/index.js';
import { A, M_USED, startFixture, type Fixture } from './plant-settings-fixture.js';

// HEAD /analytics/figures answers the kept run's id for today in a header, so an open screen fetches the figures
// (megabytes on a plant with years of history) only when it moves.

const FIGURES = '/api/v1/analytics/figures';
let f: Fixture;
beforeAll(async () => {
  f = await startFixture();
}, 180_000);
afterAll(async () => f.stop());

const head = (token: string, query = '') => f.call('HEAD', `${FIGURES}${query}`, token);
const version = async (token: string, query = ''): Promise<string> => {
  const res = await head(token, query);
  expect(res.statusCode, res.body).toBe(204);
  expect(res.body).toBe('');
  return String(res.headers[FIGURES_VERSION_HEADER]);
};

describe('the figures version (HEAD)', () => {
  it('is none before anything is kept, set once the figures are read, and moves when the run is rebuilt', async () => {
    expect(await version(f.tokens.head!)).toBe('none');
    expect((await f.call('GET', FIGURES, f.tokens.head!)).statusCode).toBe(200);
    const first = await version(f.tokens.head!);
    expect(first).not.toBe('none');
    expect(await version(f.tokens.supervisor!)).toBe(first);
    await f.admin.query(
      `INSERT INTO ticket (tenant_id, ref, kind, status, machine_id, problem, reported_at, closed_at, raised_channel, severity)
       VALUES ($1, 'BD-9101', 'stopped', 'closed', $2, 'Belt snapped', now() - interval '2 hours', now(), 'floor', 'S3')`,
      [A, M_USED],
    );
    expect(await version(f.tokens.head!)).toBe(first);
    const asOf = await withTenant(f.db.app, A, (tx) => plantToday(tx, A));
    await warmServedRun(f.db.app, { tenantId: A, asOf });
    const second = await version(f.tokens.head!);
    expect(second).not.toBe('none');
    expect(second).not.toBe(first);
  });

  it('keeps each year choice apart', async () => {
    expect(await version(f.tokens.head!, '?years=all')).toBe('none');
    expect((await f.call('GET', `${FIGURES}?years=all`, f.tokens.head!)).statusCode).toBe(200);
    const all = await version(f.tokens.head!, '?years=all');
    expect(all).not.toBe('none');
    expect(all).not.toBe(await version(f.tokens.head!));
  });

  it('answers the same with the client’s only=version marker', async () => {
    expect(await version(f.tokens.head!, '?only=version')).toBe(await version(f.tokens.head!));
    expect(await version(f.tokens.head!, '?only=version&years=all')).toBe(
      await version(f.tokens.head!, '?years=all'),
    );
  });

  it('never shows another plant’s run', async () => {
    expect(await version(f.tokens['b-admin']!)).toBe('none');
  });

  it('gives no version to a login that may not read the figures, nor for a year it cannot read', async () => {
    const refused = await head(f.tokens.operator!);
    expect(refused.statusCode).toBe(403);
    expect(refused.headers[FIGURES_VERSION_HEADER]).toBeUndefined();
    for (const years of ['soon', '2999']) {
      const bad = await head(f.tokens.head!, `?years=${years}`);
      expect(bad.statusCode, years).toBe(422);
      expect(bad.headers[FIGURES_VERSION_HEADER]).toBeUndefined();
    }
  });
});
