import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { withTenant } from '../src/kernel/index.js';
import { plantToday } from '../src/modules/plant/index.js';
import { warmAnswers } from '../src/modules/analytics/answers.js';
import { ANSWER_PROFILE, clearStampCache } from '../src/modules/analytics/stamp-cache.js';
import { A, M_FREE, startFixture, type Fixture } from './plant-settings-fixture.js';

// 17 Dec: the first Insights or Action Center read after a release or a write computed in the request (up to 3.8 s on
// Cosmos). The worker's warm now keeps both in kpi_snapshot; a read serves that copy. A marker written over the kept
// value's date shows which copy a read served.

const MARK = '2001-02-03';
let f: Fixture;
let today: string;
beforeAll(async () => {
  f = await startFixture();
  today = await withTenant(f.db.app, A, (tx) => plantToday(tx, A));
}, 180_000);
afterAll(async () => f.stop());
beforeEach(async () => {
  clearStampCache();
  await f.admin.query(`DELETE FROM kpi_snapshot WHERE profile = $1`, [ANSWER_PROFILE]);
});

/** Replaces the kept value of a key, keeping its stamp, so a read that serves the kept copy answers the marker. */
const mark = (key: string) =>
  f.admin.query(
    `UPDATE kpi_snapshot SET value = jsonb_set(value, '{value,asOf}', '"2001-02-03"')
      WHERE tenant_id = $1 AND profile = $2 AND key = $3`,
    [A, ANSWER_PROFILE, key],
  );
const keptKeys = async () =>
  (
    await f.admin.query(
      `SELECT key, as_of::text AS as_of FROM kpi_snapshot WHERE tenant_id = $1 AND profile = $2 ORDER BY key`,
      [A, ANSWER_PROFILE],
    )
  ).rows;

describe('answers the worker keeps', () => {
  it('keeps the board and both default insights for the plant date, once per data', async () => {
    await warmAnswers(f.db.app, A, today);
    expect(await keptKeys()).toEqual([
      { key: 'action-center', as_of: today },
      { key: 'insights:money', as_of: today },
      { key: 'insights:plain', as_of: today },
    ]);
    await mark('insights:plain');
    await warmAnswers(f.db.app, A, today);
    const kept = await f.admin.query(
      `SELECT value->'value' AS value FROM kpi_snapshot WHERE tenant_id = $1 AND profile = $2 AND key = 'insights:plain'`,
      [A, ANSWER_PROFILE],
    );
    // The data did not move, so the second warm left the kept copy alone.
    expect(kept.rows[0].value.asOf).toBe(MARK);
  });

  it('a fresh process serves the kept insights, and keeps serving them for a moment after the data moves', async () => {
    await warmAnswers(f.db.app, A, today);
    await mark('insights:money');
    const first = await f.call('GET', '/api/v1/analytics/insights', f.tokens.head!);
    expect(first.statusCode).toBe(200);
    expect(first.json().asOf).toBe(MARK);
    await f.admin.query(`UPDATE machine SET cell = cell WHERE id = $1`, [M_FREE]);
    clearStampCache();
    expect((await f.call('GET', '/api/v1/analytics/insights', f.tokens.head!)).json().asOf).toBe(
      MARK,
    );
  });

  it('serves the kept board only while it matches the data', async () => {
    await warmAnswers(f.db.app, A, today);
    await mark('action-center');
    const kept = await f.call('GET', '/api/v1/analytics/action-center', f.tokens.head!);
    expect(kept.json().asOf).toBe(MARK);
    await f.admin.query(`UPDATE machine SET cell = cell WHERE id = $1`, [M_FREE]);
    clearStampCache();
    const fresh = await f.call('GET', '/api/v1/analytics/action-center', f.tokens.head!);
    expect(fresh.statusCode).toBe(200);
    expect(fresh.json().asOf).toBe(today);
  });

  it('a period someone picks is never served from the kept default', async () => {
    await warmAnswers(f.db.app, A, today);
    await mark('insights:money');
    await mark('insights:plain');
    const res = await f.call('GET', `/api/v1/analytics/insights?from=${today}`, f.tokens.head!);
    expect(res.statusCode).toBe(200);
    expect(res.json().asOf).toBe(today);
  });
});
