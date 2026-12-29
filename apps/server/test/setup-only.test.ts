import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { SETUP_TEMPLATES, type SetupPreview } from '@uptimo/shared';
import { workbookBytes } from '@uptimo/shared/xlsx';
import { PASSWORD, startFixture, type Fixture } from './plant-settings-fixture.js';

/**
 * The "Setup only" login (ADR 0365): the person who sets a company up fills its lists, and does nothing else. Every name
 * here is invented.
 */
let f: Fixture;
let setupOnly = '';
beforeAll(async () => {
  f = await startFixture();
  const role = await f.call('POST', '/api/v1/access/roles', f.tokens['admin']!, {
    name: 'Setup only',
    base: 'operator',
    capabilities: ['setup.fill', 'emergency.raise'],
  });
  expect(role.statusCode, role.body).toBeLessThan(300);
  const logins = (await f.call('GET', '/api/v1/logins', f.tokens['admin']!)).json() as {
    items: { id: string; username: string }[];
  };
  const login = logins.items.find((l) => l.username === 'plant-a-operator')!;
  const moved = await f.call('PUT', `/api/v1/logins/${login.id}`, f.tokens['admin']!, {
    accessRoleId: (role.json() as { id: string }).id,
  });
  expect(moved.statusCode, moved.body).toBe(200);
  const signIn = await f.call('POST', '/api/v1/auth/login', '', {
    username: 'plant-a-operator',
    password: PASSWORD,
  });
  expect(signIn.statusCode, signIn.body).toBe(200);
  const reply = signIn.json() as { token: string; user: { grants: string[] } };
  expect([...reply.user.grants].sort()).toEqual(['emergency.raise', 'setup.fill']);
  setupOnly = reply.token;
}, 180_000);
afterAll(async () => f.stop());

describe('a "Setup only" login', () => {
  it('fills the setup lists: progress, the sheet, the company totals', async () => {
    expect((await f.call('GET', '/api/v1/setup/progress', setupOnly)).statusCode).toBe(200);
    const cells = Array<string>(SETUP_TEMPLATES.segments.length).fill('');
    cells[0] = 'TST';
    cells[1] = 'Test segment';
    const saved = await f.call('PUT', '/api/v1/setup/sheet/segments/rows', setupOnly, {
      rows: [{ row: 1, cells }],
    });
    expect(saved.statusCode, saved.body).toBe(200);
    expect((saved.json() as { rows: { state: string }[] }).rows[0]!.state).toBe('saved');
    const totals = await f.call('PUT', '/api/v1/settings/setup.targets', setupOnly, {
      value: { machines: 40, people: 25, notKept: [] },
    });
    expect(totals.statusCode, totals.body).toBe(200);
  });

  it('makes no logins and changes nobody’s access', async () => {
    expect((await f.call('GET', '/api/v1/setup/templates/logins', setupOnly)).statusCode).toBe(403);
    expect((await f.call('GET', '/api/v1/logins', setupOnly)).statusCode).toBe(403);
    const role = await f.call('POST', '/api/v1/access/roles', setupOnly, {
      name: 'Sneaky',
      base: 'admin',
    });
    expect(role.statusCode).toBe(403);
  });

  it('cannot read, preview or load a logins file, so it never hands out a first password', async () => {
    const loginsFile = (token: string) =>
      f.app.inject({
        method: 'POST',
        url: '/api/v1/setup/logins/preview',
        headers: {
          host: 'plant-a.localhost',
          authorization: `Bearer ${token}`,
          'content-type': 'application/octet-stream',
          'x-file-name': 'logins.xlsx',
        },
        payload: Buffer.from(
          workbookBytes([
            {
              name: 'Sheet1',
              rows: [
                SETUP_TEMPLATES.logins.map((c) => c.header),
                ['Test Sneaky', 'test.sneaky', 'Admin'],
              ],
            },
          ]),
        ),
      });
    expect((await loginsFile(setupOnly)).statusCode).toBe(403);
    const byAdmin = await loginsFile(f.tokens['admin']!);
    expect(byAdmin.statusCode, byAdmin.body).toBe(200);
    const { batchId } = byAdmin.json() as SetupPreview;
    const applied = await f.call('POST', `/api/v1/setup/batches/${batchId}/apply`, setupOnly);
    expect(applied.statusCode, applied.body).toBe(403);
    const logins = (await f.call('GET', '/api/v1/logins', f.tokens['admin']!)).json() as {
      items: { username: string }[];
    };
    expect(logins.items.map((l) => l.username)).not.toContain('test.sneaky');
  });

  it('is not open to a shared phone', async () => {
    expect(
      (await f.call('GET', '/api/v1/setup/progress', f.tokens['shared-head']!)).statusCode,
    ).toBe(403);
  });

  it('leaves the admin as before', async () => {
    expect(
      (await f.call('GET', '/api/v1/setup/templates/logins', f.tokens['admin']!)).statusCode,
    ).toBe(200);
  });
});
