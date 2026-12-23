import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { sendDueReports, type FeedbackConfig } from '../src/modules/feedback/index.js';
import { A, startFixture, type Fixture } from './plant-settings-fixture.js';

/**
 * Reports the server holds (ADR 0285): the reporter is told they wait, and once a key is set a report stuck for an
 * hour raises the job alarm, so a dead key or a public repository does not go unseen.
 */
let f: Fixture;

const KEYED: FeedbackConfig = {
  repo: { owner: 'acme', name: 'reports' },
  token: 'test-token',
  branch: null,
  environment: 'staging',
};
const NO_KEY: FeedbackConfig = { repo: null, token: null, branch: null, environment: 'staging' };

/** GitHub says the repository is public, so nothing may go. */
const publicRepo = async (url: string): Promise<Response> =>
  url.endsWith('/repos/acme/reports')
    ? Response.json({ private: false, default_branch: 'main' })
    : new Response('{}', { status: 404 });

/** The alarm lines the run writes to stdout. */
function alarms(): { lines: Record<string, unknown>[]; stop: () => void } {
  const lines: Record<string, unknown>[] = [];
  const spy = vi.spyOn(process.stdout, 'write').mockImplementation((chunk: unknown) => {
    const text = String(chunk);
    if (text.includes('"alarm"')) lines.push(JSON.parse(text) as Record<string, unknown>);
    return true;
  });
  return { lines, stop: () => spy.mockRestore() };
}

beforeAll(async () => {
  f = await startFixture();
  // One report made two hours before the runs below that never went. Its times are on the runs' own clock, not the
  // wall clock: with now() the report stopped being due once the wall clock passed 03:00:30Z on 23 Dec 2026.
  await f.admin.query(
    `INSERT INTO feedback_report (tenant_id, client_key, kind, description, role, created_at, next_attempt_at)
      VALUES ($1, 'held-old', 'bug', 'The PM page is blank', 'operator', $2, $2)`,
    [A, '2026-12-23T01:00:30Z'],
  );
}, 240_000);

afterAll(async () => {
  await f?.stop();
});

afterEach(() => vi.restoreAllMocks());

describe('reports the server holds', () => {
  it('tells the reporter they wait while no key is set', async () => {
    const res = await f.call('GET', '/api/v1/feedback/mine', f.tokens.operator!);
    expect(res.statusCode).toBe(200);
    expect(res.json().context.sending).toBe(false);
  });

  it('raises one alarm per plant at the top of the hour when a key is set but reports are stuck', async () => {
    const seen = alarms();
    const top = new Date('2026-12-23T03:00:30Z');
    const summary = await sendDueReports({
      pool: f.db.app,
      config: KEYED,
      now: top,
      fetch: publicRepo,
    });
    seen.stop();
    expect(summary.holdReason).toMatch(/public/);
    const stuck = seen.lines.filter((l) => l.alarm === 'reports-stuck');
    expect(stuck).toHaveLength(1);
    expect(stuck[0]).toMatchObject({ level: 50, job: 'feedback.send', tenantId: A, count: 1 });
    expect(String(stuck[0]!.error)).toMatch(/public/);
  });

  it('stays quiet in the other runs of the hour, and before any key is set', async () => {
    const seen = alarms();
    await sendDueReports({
      pool: f.db.app,
      config: KEYED,
      now: new Date('2026-12-23T03:30:00Z'),
      fetch: publicRepo,
    });
    await sendDueReports({ pool: f.db.app, config: NO_KEY, now: new Date('2026-12-23T04:00:00Z') });
    seen.stop();
    expect(seen.lines.filter((l) => l.alarm === 'reports-stuck')).toHaveLength(0);
  });
});
