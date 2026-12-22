import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { compareReplySchema, fixSearchReplySchema, STALE_OK_HEADER } from '@uptimo/shared';
import { withTenant } from '../src/kernel/index.js';
import { plantToday } from '../src/modules/plant/index.js';
import { engineDataLoads } from '../src/modules/analytics/engine-data-cache.js';
import { A, M_USED, startFixture, type Fixture } from './plant-settings-fixture.js';

/**
 * Fix Finder and Compare read the whole plant once per change of the plant's data, not once per request. Fix Finder has
 * a write in between in the very next answer; Compare answers from the kept load and loads the new one behind it
 * (ADR 0271).
 */

let f: Fixture;
let today: string;
let nextRef = 8600;

async function seedBreakdown(problem: string): Promise<void> {
  nextRef += 1;
  const at = `${today}T08:00:00+05:30`;
  const ticket = (
    await f.admin.query(
      `INSERT INTO ticket (tenant_id, ref, kind, status, machine_id, problem, reported_at, closed_at, severity, downtime_min, raised_channel)
       VALUES ($1, $2, 'stopped', 'closed', $3, $4, $5, $5, 'S3', 90, 'backfill') RETURNING id`,
      [A, `BD-${nextRef}`, M_USED, problem, at],
    )
  ).rows[0].id as string;
  await f.admin.query(
    `INSERT INTO breakdown_report (tenant_id, ticket_id, machine_id, date, shift_code, problem, corrective_action, spare_used, downtime_min, maint_code)
     VALUES ($1, $2, $3, $4, 'DAY', $5, 'Fixed it', 'Belt', 90, 'BRG')`,
    [A, ticket, M_USED, today, problem],
  );
}

const search = async () =>
  fixSearchReplySchema.parse(
    (
      await f.call('GET', `/api/v1/analytics/fix-search?machineId=${M_USED}`, f.tokens.technician!)
    ).json(),
  );

beforeAll(async () => {
  f = await startFixture();
  today = await withTenant(f.db.app, A, (tx) => plantToday(tx, A));
  await seedBreakdown('Spindle overload alarm');
}, 180_000);

afterAll(async () => f.stop());

describe('engineDataNow', () => {
  it('loads the plant once for repeated reads, and again as soon as its data changes', async () => {
    const before = engineDataLoads();
    expect((await search()).cases).toHaveLength(1);
    expect((await search()).cases).toHaveLength(1);
    const compare = await f.call('GET', '/api/v1/analytics/compare', f.tokens.plant_head!);
    expect(compare.statusCode).toBe(200);
    expect(engineDataLoads() - before).toBe(1);
    await seedBreakdown('Coolant pump not running');
    expect((await search()).cases).toHaveLength(2);
    expect(engineDataLoads() - before).toBe(2);
  });

  it('Compare answers from the kept load after a write, and the new load follows behind it', async () => {
    const compare = async () => {
      const reply = await f.app.inject({
        method: 'GET',
        url: '/api/v1/analytics/compare',
        headers: {
          host: 'plant-a.localhost',
          authorization: `Bearer ${f.tokens.plant_head!}`,
          [STALE_OK_HEADER]: '1',
        },
      });
      expect(reply.statusCode).toBe(200);
      return compareReplySchema.parse(reply.json());
    };
    expect((await compare()).stale).toBeUndefined();
    const before = engineDataLoads();
    await seedBreakdown('Hydraulic leak at the clamp');
    // Answered from the load before the write, and says so.
    expect((await compare()).stale).toBe(true);
    expect(engineDataLoads()).toBe(before);
    await expect.poll(engineDataLoads, { timeout: 10_000 }).toBe(before + 1);
    // The next read finds the new load kept: fresh, and no further load.
    expect((await compare()).stale).toBeUndefined();
    expect(engineDataLoads()).toBe(before + 1);
    expect((await search()).cases).toHaveLength(3);
    expect(engineDataLoads()).toBe(before + 1);
  });

  it('an app that does not say it can take a stale answer gets the fresh one, loaded in the request', async () => {
    const plain = async () =>
      compareReplySchema.parse(
        (await f.call('GET', '/api/v1/analytics/compare', f.tokens.plant_head!)).json(),
      );
    await plain();
    const before = engineDataLoads();
    await seedBreakdown('Chuck not gripping');
    expect((await plain()).stale).toBeUndefined();
    expect(engineDataLoads()).toBe(before + 1);
  });
});
