import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { analyticsRunsStarted } from '../src/modules/analytics/routes.js';
import { startFixture, type Fixture } from './plant-settings-fixture.js';

/**
 * `POST /analytics/run` many times at once (API fuzz, 21 Dec: 40 calls ended in 500s when each waited in an open
 * transaction behind the others' engine runs). Calls for the same plant and date share one run, and none of them
 * holds a transaction while the engine works.
 */

let f: Fixture;

beforeAll(async () => {
  f = await startFixture();
}, 180_000);

afterAll(async () => f.stop());

describe('POST /analytics/run at once', () => {
  it('answers every call with one shared run, and a later call runs again', async () => {
    const before = analyticsRunsStarted();
    const replies = await Promise.all(
      Array.from({ length: 12 }, () =>
        f.call('POST', '/api/v1/analytics/run', f.tokens.plant_head!, {}),
      ),
    );
    expect(replies.map((res) => res.statusCode)).toEqual(replies.map(() => 200));
    expect(new Set(replies.map((res) => res.body)).size).toBe(1);
    expect(analyticsRunsStarted() - before).toBe(1);
    const later = await f.call('POST', '/api/v1/analytics/run', f.tokens.plant_head!, {});
    expect(later.statusCode).toBe(200);
    expect(analyticsRunsStarted() - before).toBe(2);
  });
});
