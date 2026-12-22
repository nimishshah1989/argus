import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { loginLines, parseTrialArgs } from '../../../tools/demo-trial.js';
import { buildApp } from '../src/app.js';
import { DEMO_SLUG } from '../src/seed/demo-data.js';
import { createDemo, type DemoOptions } from '../src/seed/demo-load.js';
import {
  endTrial,
  extendTrial,
  lastDayFor,
  listTrials,
  sweepTrials,
  trialPassword,
  trialSlug,
} from '../src/seed/demo-trials.js';
import { startTestDb, type TestDb } from './harness.js';

const demo: DemoOptions = { asOf: '2026-12-14', password: 'made-up-demo-pass', reset: false };

describe('prospect trials on paper', () => {
  it('turns a prospect name into an address label, and refuses the product names', () => {
    expect(trialSlug('Acme Forgings Pvt. Ltd.')).toBe('acme-forgings-pvt-ltd');
    expect(trialSlug('  Shree Gaṇesh Auto 2  ')).toBe('shree-ganesh-auto-2');
    expect(() => trialSlug('Demo')).toThrow('kept for the product');
    expect(() => trialSlug('Cosmos')).toThrow('kept for the product');
    expect(() => trialSlug('42')).toThrow('cannot be an address');
  });

  it('makes a fresh, typeable password each time', () => {
    const a = trialPassword();
    expect(a).toMatch(/^[a-z2-9]{4}-[a-z2-9]{4}-[a-z2-9]{4}$/);
    expect(a).not.toMatch(/[01ilo]/);
    expect(trialPassword()).not.toBe(a);
  });

  it('reads its commands; three days by default, at most thirty', () => {
    expect(parseTrialArgs(['new', 'Acme Forgings'])).toEqual({
      command: 'new',
      name: 'Acme Forgings',
      slug: 'acme-forgings',
      days: 3,
      allowRemote: false,
    });
    expect(parseTrialArgs(['new', 'Acme', '--slug', 'acme-test', '--days', '5'])).toMatchObject({
      slug: 'acme-test',
      days: 5,
    });
    expect(parseTrialArgs(['extend', 'acme', '--days', '2', '--allow-remote'])).toEqual({
      command: 'extend',
      slug: 'acme',
      days: 2,
      allowRemote: true,
    });
    expect(parseTrialArgs(['sweep', '--allow-remote'])).toEqual({
      command: 'sweep',
      allowRemote: true,
    });
    expect(() => parseTrialArgs(['new', 'Acme', '--days', '31'])).toThrow('1 to 30');
    expect(() => parseTrialArgs(['new'])).toThrow('usage');
    expect(() => parseTrialArgs(['drop', 'acme'])).toThrow('usage');
    expect(lastDayFor('2026-12-22', 3)).toBe('2026-12-24');
  });

  it('hands out the main logins with the one password', () => {
    const lines = loginLines('abcd-efgh-jkmn').join('\n');
    for (const user of ['admin', 'tarak', 'navya', 'board']) expect(lines).toContain(user);
    expect(lines).toContain('password: abcd-efgh-jkmn');
  });
});

describe('prospect trials beside the demo', () => {
  let db: TestDb;
  const today = '2026-12-22';
  const trial = { slug: 'acme', name: 'Acme Forgings', lastDay: lastDayFor(today, 3) };
  const password = 'kq7m-x3vd-9pwe';
  const count = async (sql: string, args: unknown[] = []): Promise<number> =>
    Number((await db.admin.query(sql, args)).rows[0].n);
  const signIn = async (slug: string, pass: string) => {
    const app = await buildApp({ pool: db.app, logger: false, rateLimitMax: 1_000_000 });
    try {
      return await app.inject({
        method: 'POST',
        url: '/api/v1/auth/login',
        headers: { host: `${slug}.demo.example.com`, 'content-type': 'application/json' },
        payload: { username: 'tarak', password: pass },
      });
    } finally {
      await app.close();
    }
  };

  beforeAll(async () => {
    db = await startTestDb();
    await createDemo({ owner: db.admin, app: db.app }, demo);
    await createDemo(
      { owner: db.admin, app: db.app, buildApp },
      { ...demo, asOf: today, password, live: true, company: trial },
    );
  }, 600_000);

  afterAll(async () => {
    await db.stop();
  });

  it('is its own company with the demo plant, live state and the prospect name', async () => {
    expect(await listTrials(db.admin)).toEqual([
      { slug: 'acme', name: 'Acme Forgings', lastDay: '2026-12-24', status: 'active' },
    ]);
    const id = (await db.admin.query("SELECT id FROM tenant WHERE slug = 'acme'")).rows[0].id;
    expect(await count('SELECT count(*) AS n FROM machine WHERE tenant_id = $1', [id])).toBe(36);
    expect(
      await count("SELECT count(*) AS n FROM ticket WHERE tenant_id = $1 AND status <> 'closed'", [
        id,
      ]),
    ).toBeGreaterThan(0);
    // Its people share the one password they are sent, so no sign-in asks for a new one.
    expect(
      await count('SELECT count(*) AS n FROM login WHERE tenant_id = $1 AND must_change_password', [
        id,
      ]),
    ).toBe(0);
    const res = await signIn('acme', password);
    expect(res.statusCode).toBe(200);
    expect((await signIn(DEMO_SLUG, password)).statusCode).toBe(401);
  });

  it('leaves the demo reset working, and still refuses a real company beside them', async () => {
    const before = await count(
      "SELECT count(*) AS n FROM ticket t JOIN tenant c ON c.id = t.tenant_id WHERE c.slug = 'acme'",
    );
    await createDemo({ owner: db.admin, app: db.app }, { ...demo, reset: true });
    expect(
      await count(
        "SELECT count(*) AS n FROM ticket t JOIN tenant c ON c.id = t.tenant_id WHERE c.slug = 'acme'",
      ),
    ).toBe(before);
    await expect(
      createDemo(
        { owner: db.admin, app: db.app },
        { ...demo, company: { ...trial, name: 'Again' } },
      ),
    ).rejects.toThrow('already exists');
    await db.admin.query(
      "INSERT INTO tenant (slug, name, language, time_zone) VALUES ('real', 'Real', 'en', 'Asia/Kolkata')",
    );
    try {
      await expect(
        createDemo({ owner: db.admin, app: db.app }, { ...demo, reset: true }),
      ).rejects.toThrow('holds 1 other company');
    } finally {
      await db.admin.query("DELETE FROM tenant WHERE slug = 'real'");
    }
  }, 300_000);

  it('stops the night after its last day, can be extended, and is deleted the night after', async () => {
    expect(await sweepTrials(db.admin, '2026-12-24')).toEqual({ stopped: [], deleted: [] });
    expect(await sweepTrials(db.admin, '2026-12-25')).toEqual({ stopped: ['acme'], deleted: [] });
    expect((await signIn('acme', password)).statusCode).toBe(404);
    // Extended before it is deleted: it opens again, counted from yesterday.
    expect((await extendTrial(db.admin, 'acme', 2, '2026-12-25')).lastDay).toBe('2026-12-26');
    expect((await signIn('acme', password)).statusCode).toBe(200);
    expect(await sweepTrials(db.admin, '2026-12-27')).toEqual({ stopped: ['acme'], deleted: [] });
    expect(await sweepTrials(db.admin, '2026-12-28')).toEqual({ stopped: [], deleted: ['acme'] });
    expect(await count("SELECT count(*) AS n FROM tenant WHERE slug = 'acme'")).toBe(0);
    expect(await count("SELECT count(*) AS n FROM tenant WHERE slug = 'demo'")).toBe(1);
    await expect(extendTrial(db.admin, 'acme', 1, '2026-12-28')).rejects.toThrow('no trial');
  });

  it('never ends the demo or another company as a trial', async () => {
    await expect(endTrial(db.admin, DEMO_SLUG)).rejects.toThrow('no trial');
    expect(await count("SELECT count(*) AS n FROM tenant WHERE slug = 'demo'")).toBe(1);
  });
});
