import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { engineDataLoads, loadPlantsOnStart } from '../src/modules/analytics/engine-data-cache.js';
import { startFixture, type Fixture } from './plant-settings-fixture.js';

/** A server that starts loads its plants behind the listener, so the first Compare loads nothing in the request. */

let f: Fixture;

beforeAll(async () => {
  f = await startFixture();
}, 180_000);

afterAll(async () => f.stop());

describe('loadPlantsOnStart', () => {
  it('keeps each plant loaded, so the first Compare read loads nothing', async () => {
    const failed: string[] = [];
    const before = engineDataLoads();
    await loadPlantsOnStart(f.db.app, (_error, tenantId) => failed.push(tenantId));
    expect(failed).toEqual([]);
    expect(engineDataLoads()).toBeGreaterThan(before);
    const loaded = engineDataLoads();
    const compare = await f.call('GET', '/api/v1/analytics/compare', f.tokens.plant_head!);
    expect(compare.statusCode).toBe(200);
    expect(engineDataLoads()).toBe(loaded);
  });
});
