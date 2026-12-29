import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { SETUP_TEMPLATES, type SetupApply, type SetupPreview } from '@uptimo/shared';
import { workbookBytes } from '@uptimo/shared/xlsx';
import { startFixture, type Fixture } from './plant-settings-fixture.js';

/**
 * The logins file (ADR 0356): no password column; each new login gets a one-time password, handed out once in the
 * Load reply, that works for the first sign-in and must then be changed. A file never changes or resets a login that
 * exists. Every name here is invented.
 */
let f: Fixture;
beforeAll(async () => {
  f = await startFixture();
}, 180_000);
afterAll(async () => f.stop());

const admin = () => f.tokens['b-admin']!;
const heads = (step: 'people' | 'logins') => SETUP_TEMPLATES[step].map((c) => c.header);

async function load(step: 'people' | 'logins', rows: string[][]) {
  const previewed = await f.app.inject({
    method: 'POST',
    url: `/api/v1/setup/${step}/preview`,
    headers: {
      host: 'plant-b.localhost',
      authorization: `Bearer ${admin()}`,
      'content-type': 'application/octet-stream',
      'x-file-name': `${step}.xlsx`,
    },
    payload: Buffer.from(workbookBytes([{ name: 'Sheet1', rows: [heads(step), ...rows] }])),
  });
  expect(previewed.statusCode, previewed.body).toBe(200);
  const preview = previewed.json() as SetupPreview;
  const applied = await f.call('POST', `/api/v1/setup/batches/${preview.batchId}/apply`, admin());
  expect(applied.statusCode, applied.body).toBe(200);
  return { preview, applied: applied.json() as SetupApply };
}

describe('the logins file', () => {
  it('hands out one first password per new login, once, and the login must change it', async () => {
    await load('people', [['Test Joiner', '', '', 'maintenance', '', '', '']]);
    const { applied } = await load('logins', [['Test Joiner', 'test.joiner', 'Technician']]);
    expect(applied.counts.new).toBe(1);
    expect(applied.handout).toHaveLength(1);
    const [given] = applied.handout!;
    expect(given!.username).toBe('test.joiner');
    expect(given!.password).toMatch(/^[A-Za-z2-9]{12}$/);
    const signIn = await f.app.inject({
      method: 'POST',
      url: '/api/v1/auth/login',
      headers: { host: 'plant-b.localhost' },
      payload: { username: 'test.joiner', password: given!.password },
    });
    expect(signIn.statusCode, signIn.body).toBe(200);
    expect(JSON.stringify(signIn.json())).toContain('"mustChangePassword":true');
  });

  it('never changes or resets a login that exists', async () => {
    const again = await load('logins', [['Test Joiner', 'test.joiner', 'Technician']]);
    expect(again.applied.counts).toEqual({ new: 0, change: 0, same: 1, error: 0 });
    expect(again.applied.handout).toBeUndefined();
    const { preview } = await load('logins', [['Test Joiner', 'test.joiner', 'Admin']]);
    expect(preview.rows[0]!.state).toBe('error');
    expect(preview.rows[0]!.problem).toContain('never changes a login');
  });
});

describe('the logins file and "give access" approval', () => {
  it('waits for a second admin when a new login would see Settings, and loads at once when it would not', async () => {
    // "Give access" needs two admins: the second comes from a file while the approval is still off.
    await load('people', [['Test Deputy', '', '', 'maintenance', '', '', '']]);
    await load('logins', [['Test Deputy', 'test.deputy', 'Admin']]);
    const on = await f.call('PUT', '/api/v1/approvals/switches', admin(), { on: ['access'] });
    expect(on.statusCode, on.body).toBe(200);
    await load('people', [
      ['Test Second', '', '', 'maintenance', '', '', ''],
      ['Test Third', '', '', 'maintenance', '', '', ''],
    ]);
    const quiet = await load('logins', [['Test Third', 'test.third', 'Operator']]);
    expect(quiet.applied.handout).toHaveLength(1);

    const previewed = await f.app.inject({
      method: 'POST',
      url: '/api/v1/setup/logins/preview',
      headers: {
        host: 'plant-b.localhost',
        authorization: `Bearer ${admin()}`,
        'content-type': 'application/octet-stream',
        'x-file-name': 'logins.xlsx',
      },
      payload: Buffer.from(
        workbookBytes([
          { name: 'Sheet1', rows: [heads('logins'), ['Test Second', 'test.second', 'Admin']] },
        ]),
      ),
    });
    expect(previewed.statusCode, previewed.body).toBe(200);
    const { batchId } = previewed.json() as SetupPreview;
    const held = await f.call('POST', `/api/v1/setup/batches/${batchId}/apply`, admin());
    expect(held.statusCode, held.body).toBe(409);
    expect(held.json().error.code).toBe('approval_waiting');
    await f.call('PUT', '/api/v1/approvals/switches', admin(), { on: [] });
  });
});
