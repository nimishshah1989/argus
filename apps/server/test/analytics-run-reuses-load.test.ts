import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { withTenant } from '../src/kernel/index.js';
import { plantToday } from '../src/modules/plant/index.js';
import { engineDataLoads } from '../src/modules/analytics/engine-data-cache.js';
import { runForTenant } from '../src/modules/analytics/service.js';
import { A, startFixture, type Fixture } from './plant-settings-fixture.js';

/**
 * The figures engine reads the whole plant through `engineDataNow`: when the worker runs several cold dates one after
 * another, the plant is loaded once, not once per run, and the frozen load gives the same figures.
 */

let f: Fixture;
let today: string;

beforeAll(async () => {
  f = await startFixture();
  today = await withTenant(f.db.app, A, (tx) => plantToday(tx, A));
}, 180_000);

afterAll(async () => f.stop());

describe('runForTenant', () => {
  it('loads the plant once for several runs while its data is unchanged', async () => {
    const before = engineDataLoads();
    const first = await withTenant(f.db.app, A, (tx) =>
      runForTenant(tx, { tenantId: A, asOf: today }),
    );
    const again = await withTenant(f.db.app, A, (tx) =>
      runForTenant(tx, { tenantId: A, asOf: today }),
    );
    await withTenant(f.db.app, A, (tx) =>
      runForTenant(tx, { tenantId: A, asOf: today, years: 'all' }),
    );
    expect(engineDataLoads() - before).toBe(1);
    expect(JSON.stringify(again)).toBe(JSON.stringify(first));
  });
});
