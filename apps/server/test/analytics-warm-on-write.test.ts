import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { FIGURES_WARM_QUEUE } from '../src/modules/analytics/served.js';
import { writeWarmKey } from '../src/modules/analytics/warm-on-write.js';
import { A, B, startFixture, type Fixture } from './plant-settings-fixture.js';

// ADR 0077: a signed-in write that succeeds queues one warm of the plant's figures, so the first head to read after
// a close is served the new figures instead of queuing the warm then. The fixture runs as `api`: jobs stay queued.

const LISTS = '/api/v1/settings/lists';
let f: Fixture;
beforeAll(async () => {
  f = await startFixture();
}, 180_000);
afterAll(async () => f.stop());
beforeEach(async () => {
  await f.admin.query('DELETE FROM pgboss.job WHERE name = $1', [FIGURES_WARM_QUEUE]);
});

type Job = { tenant: string; as_of: string | null; key: string | null };
const jobs = async (): Promise<Job[]> =>
  (
    await f.admin.query(
      `SELECT data->>'tenantId' AS tenant, data->>'asOf' AS as_of, singleton_key AS key
         FROM pgboss.job WHERE name = $1 ORDER BY created_on`,
      [FIGURES_WARM_QUEUE],
    )
  ).rows as Job[];
/** The hook runs after the reply is sent, so give it a moment before saying nothing was queued. */
const settled = async (want: number): Promise<Job[]> => {
  for (let i = 0; i < 40; i += 1) {
    const now = await jobs();
    if (now.length >= want && want > 0) return now;
    await new Promise((ok) => setTimeout(ok, 50));
  }
  return jobs();
};
let n = 0;
const addCode = (token: string, code = `W${(n += 1)}`) =>
  f.call('POST', `${LISTS}/maint_code`, token, { code, label: 'Warm test' });

describe('figures warm after a write (ADR 0077)', () => {
  it('queues one warm of the writer’s plant today after a successful write', async () => {
    const made = await addCode(f.tokens.head!);
    expect(made.statusCode, made.body).toBe(201);
    expect(await settled(1)).toEqual([{ tenant: A, as_of: null, key: writeWarmKey(A) }]);
  });

  it('queues it for the plant that wrote, never another', async () => {
    const made = await addCode(f.tokens['b-admin']!);
    expect(made.statusCode, made.body).toBe(201);
    expect((await settled(1)).map((job) => job.tenant)).toEqual([B]);
  });

  it('queues one job for a burst of writes', async () => {
    const replies = await Promise.all(Array.from({ length: 8 }, () => addCode(f.tokens.head!)));
    for (const reply of replies) expect(reply.statusCode, reply.body).toBe(201);
    await settled(2);
    expect(await jobs()).toHaveLength(1);
  });

  it('queues nothing after a refused write or a read', async () => {
    const refused = await f.call('POST', `${LISTS}/maint_code`, f.tokens.head!, { label: '' });
    expect(refused.statusCode).toBeGreaterThanOrEqual(400);
    const read = await f.call('GET', `${LISTS}/maint_code`, f.tokens.head!);
    expect(read.statusCode, read.body).toBe(200);
    expect(await settled(0)).toEqual([]);
  });
});
