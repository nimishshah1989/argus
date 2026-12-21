import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { awaitKeptRun } from '../src/modules/analytics/figures-cold.js';
import {
  engineRunsInRead,
  resetEngineRunsInRead,
  warmServedRun,
} from '../src/modules/analytics/served.js';
import { A, startFixture, type Fixture } from './plant-settings-fixture.js';

// In the API process (ROLE=api) a figures read never runs the engine: a date nothing is kept for is computed by the
// worker while the read waits, so the API keeps answering everyone else (21 Dec: six cold reads froze Cosmos 20 s).

const FIGURES = '/api/v1/analytics/figures';
let f: Fixture;
const role = process.env.ROLE;
beforeAll(async () => {
  f = await startFixture();
}, 180_000);
afterAll(async () => f.stop());
afterEach(() => {
  if (role === undefined) delete process.env.ROLE;
  else process.env.ROLE = role;
});

describe('a cold figures read in the API process', () => {
  it('waits for the worker’s run instead of computing, then serves it', async () => {
    process.env.ROLE = 'api';
    resetEngineRunsInRead();
    const day = '2026-09-14';
    const read = f.call('GET', `${FIGURES}?asOf=${day}`, f.tokens.head!);
    await new Promise((resolve) => setTimeout(resolve, 300));
    await warmServedRun(f.db.app, { tenantId: A, asOf: day });
    const res = await read;
    expect(res.statusCode, res.body).toBe(200);
    expect(engineRunsInRead()).toBe(0);
    expect((res.json() as { asOf: string }).asOf).toBe(day);
  });

  it('stops waiting when no run comes', async () => {
    expect(await awaitKeptRun(f.db.app, { tenantId: A, asOf: '2026-08-01' }, 600)).toBe(false);
  });

  it('still computes in the read where the process also runs the jobs', async () => {
    delete process.env.ROLE;
    resetEngineRunsInRead();
    const res = await f.call('GET', `${FIGURES}?asOf=2026-09-20`, f.tokens.head!);
    expect(res.statusCode).toBe(200);
    expect(engineRunsInRead()).toBe(1);
  });
});
