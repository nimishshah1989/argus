import type { PgBoss } from 'pg-boss';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { withTenant } from '../src/kernel/index.js';
import {
  BOOT_WARM_KEY,
  ENGINE_FREEZE_VERSION,
  ENGINE_RUN_VERSION,
  startEngineJobs,
} from '../src/modules/analytics/jobs.js';
import { ENGINE_FREEZE_QUEUE } from '../src/modules/analytics/freeze.js';
import { ENGINE_RUN_QUEUE } from '../src/modules/analytics/run.js';
import { FIGURES_WARM_QUEUE } from '../src/modules/analytics/served.js';
import { byDataStamp, clearStampCache } from '../src/modules/analytics/stamp-cache.js';
import { A, B, M_FREE, startFixture, type Fixture } from './plant-settings-fixture.js';

// 17 Dec (Cosmos felt slow): the Action Center and the insights recomputed the whole history on every read, and the
// figures engine ran inside the API process. These pin the in-process answer cache and the engine jobs' schedules.

let f: Fixture;
beforeAll(async () => {
  f = await startFixture();
}, 180_000);
afterAll(async () => f.stop());
beforeEach(() => clearStampCache());

const ask = (tenantId: string, compute: () => Promise<string>, extraTables?: string[]) =>
  withTenant(f.db.app, tenantId, (tx) =>
    byDataStamp(tx, tenantId, {
      kind: 'test',
      key: 'k',
      compute,
      ...(extraTables && { extraTables }),
    }),
  );

describe('answers kept by data stamp', () => {
  it('computes once while the data holds, and again after a write to a stamped table', async () => {
    const compute = vi.fn(async () => `run-${compute.mock.calls.length}`);
    expect(await ask(A, compute)).toBe('run-1');
    expect(await ask(A, compute)).toBe('run-1');
    expect(compute).toHaveBeenCalledTimes(1);
    await f.admin.query(`UPDATE machine SET cell = cell WHERE id = $1`, [M_FREE]);
    expect(await ask(A, compute)).toBe('run-2');
    expect(compute).toHaveBeenCalledTimes(2);
  });

  it('keeps each plant apart', async () => {
    const compute = vi.fn(async () => `run-${compute.mock.calls.length}`);
    await ask(A, compute);
    await ask(B, compute);
    expect(compute).toHaveBeenCalledTimes(2);
  });

  it('a write to an extra table moves only the answers that name it', async () => {
    const plain = vi.fn(async () => 'plain');
    const withExtra = vi.fn(async () => `extra-${withExtra.mock.calls.length}`);
    await ask(A, plain);
    await ask(A, withExtra, ['intervention']);
    await f.admin.query(
      `INSERT INTO intervention (tenant_id, machine_id, changed_on) VALUES ($1, $2, '2026-01-02')`,
      [A, M_FREE],
    );
    await ask(A, plain);
    expect(await ask(A, withExtra, ['intervention'])).toBe('extra-2');
    expect(plain).toHaveBeenCalledTimes(1);
  });

  it('a transaction that writes never gets the answer from before its write', async () => {
    const compute = vi.fn(async () => `run-${compute.mock.calls.length}`);
    await ask(A, compute);
    const inside = await withTenant(f.db.app, A, async (tx) => {
      await tx.query(`UPDATE machine SET cell = cell WHERE id = $1`, [M_FREE]);
      return byDataStamp(tx, A, { kind: 'test', key: 'k', compute });
    });
    expect(inside).toBe('run-2');
  });
});

describe('engine job schedules', () => {
  it('schedule each engine job with a payload its worker accepts, and warm the figures when a worker starts', async () => {
    const schedules: [string, unknown][] = [];
    const sends: [string, unknown, unknown][] = [];
    const boss = {
      getQueue: async () => ({}),
      createQueue: async () => undefined,
      schedule: async (queue: string, _cron: string, data: unknown) => {
        schedules.push([queue, data]);
      },
      send: async (queue: string, data: unknown, options: unknown) => {
        sends.push([queue, data, options]);
        return 'job-id';
      },
      work: async () => 'worker-id',
    } as unknown as PgBoss;
    await startEngineJobs(boss, { pool: f.db.app }, 'worker');
    expect(Object.fromEntries(schedules)).toMatchObject({
      [ENGINE_FREEZE_QUEUE]: { v: ENGINE_FREEZE_VERSION },
      [ENGINE_RUN_QUEUE]: { v: ENGINE_RUN_VERSION },
      [FIGURES_WARM_QUEUE]: { v: 1 },
    });
    expect(sends).toEqual([[FIGURES_WARM_QUEUE, { v: 1 }, { singletonKey: BOOT_WARM_KEY }]]);
  });

  it('an API-only process queues no warm on start', async () => {
    const send = vi.fn();
    const boss = {
      getQueue: async () => ({}),
      createQueue: async () => undefined,
      send,
    } as unknown as PgBoss;
    await startEngineJobs(boss, { pool: f.db.app }, 'api');
    expect(send).not.toHaveBeenCalled();
  });
});
