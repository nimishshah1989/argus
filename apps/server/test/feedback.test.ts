import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { restoreReports, sendDueReports, unsentReports } from '../src/modules/feedback/index.js';
import type { FeedbackConfig } from '../src/modules/feedback/index.js';
import { A, B, startFixture, type Fixture } from './plant-settings-fixture.js';

/**
 * Reports from inside the app (ADR 0285). Nothing here talks to GitHub: a stand-in answers its four calls, so the
 * tests can say which were made, in what order, and that nothing goes to a public repository.
 */
let f: Fixture;

// The smallest valid PNG: 1x1, one grey pixel.
const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAAAAAA6fptVAAAACklEQVR4nGNgAAAAAgABSK+kcQAAAABJRU5ErkJggg==',
  'base64',
);

const report = (over: object = {}) => ({
  clientKey: `key-${Math.random().toString(36).slice(2, 12)}`,
  kind: 'bug',
  description: 'The PM page does not scroll on my phone\nIt stops halfway, @someone saw it too',
  page: '/analytics/pm-dates?month=2026-12',
  device: 'Chrome 131 on Android, 412×915',
  shots: [{ data: PNG.toString('base64') }],
  ...over,
});

const CONFIG: FeedbackConfig = {
  repo: { owner: 'acme', name: 'reports' },
  token: 'test-token',
  branch: null,
  environment: 'staging',
};

interface Seen {
  method: string;
  url: string;
  body: Record<string, unknown> | null;
}

/** A stand-in for GitHub: the repository is private unless told otherwise; issues are numbered from 41. */
function fakeGitHub(opts: { private?: boolean; failIssue?: boolean } = {}) {
  const seen: Seen[] = [];
  let next = 41;
  const fetch = async (url: string, init: RequestInit): Promise<Response> => {
    const body = init.body ? (JSON.parse(String(init.body)) as Record<string, unknown>) : null;
    seen.push({ method: init.method ?? 'GET', url, body });
    const auth = (init.headers as Record<string, string>).authorization;
    if (auth !== 'Bearer test-token') return new Response('{}', { status: 401 });
    if (url === 'https://api.github.com/repos/acme/reports')
      return Response.json({ private: opts.private ?? true, default_branch: 'main' });
    if (url.includes('/contents/')) return Response.json({}, { status: 201 });
    if (url.endsWith('/issues')) {
      if (opts.failIssue) return new Response('{}', { status: 502 });
      const number = next++;
      return Response.json(
        { number, html_url: `https://github.com/acme/reports/issues/${number}` },
        { status: 201 },
      );
    }
    return new Response('{}', { status: 404 });
  };
  return { seen, fetch };
}

async function queued(): Promise<
  { status: string; attempts: number; last_error: string | null }[]
> {
  return (
    await f.admin.query(
      "SELECT status, attempts, last_error FROM feedback_report WHERE tenant_id = $1 AND client_key LIKE 'key-%' ORDER BY created_at",
      [A],
    )
  ).rows;
}

/** Every report of this file due now, as if two minutes had passed for each held one. */
const makeDue = () =>
  f.admin.query(
    "UPDATE feedback_report SET next_attempt_at = now() - interval '1 second' WHERE client_key LIKE 'key-%' AND status = 'queued'",
  );

beforeAll(async () => {
  f = await startFixture();
}, 240_000);

afterAll(async () => {
  await f?.stop();
});

describe('sending a report', () => {
  it('keeps a report with its picture and says it is waiting', async () => {
    const res = await f.call('POST', '/api/v1/feedback', f.tokens.operator!, report());
    expect(res.statusCode, res.body).toBe(201);
    expect(res.json()).toMatchObject({ kind: 'bug', shots: 1, state: 'waiting', number: null });
  });

  it('files a retried send once', async () => {
    const body = report();
    const first = await f.call('POST', '/api/v1/feedback', f.tokens.supervisor!, body);
    const again = await f.call('POST', '/api/v1/feedback', f.tokens.supervisor!, body);
    expect(again.statusCode).toBe(201);
    expect(again.json().id).toBe(first.json().id);
    // Another login with the same key gets nobody's report.
    const other = await f.call('POST', '/api/v1/feedback', f.tokens.head!, body);
    expect(other.statusCode).toBe(409);
  });

  it('refuses the wall board, a picture that is not a picture, and an empty text', async () => {
    const board = await f.call('POST', '/api/v1/feedback', f.tokens.board!, report());
    expect(board.statusCode).toBe(403);
    const pdf = Buffer.from('%PDF-1.4 not a picture').toString('base64');
    const bad = await f.call(
      'POST',
      '/api/v1/feedback',
      f.tokens.operator!,
      report({ shots: [{ data: pdf }] }),
    );
    expect(bad.statusCode).toBe(422);
    const empty = await f.call(
      'POST',
      '/api/v1/feedback',
      f.tokens.operator!,
      report({ description: '  ' }),
    );
    expect(empty.statusCode).toBe(422);
    const four = report({
      shots: Array.from({ length: 4 }, () => ({ data: PNG.toString('base64') })),
    });
    expect((await f.call('POST', '/api/v1/feedback', f.tokens.operator!, four)).statusCode).toBe(
      422,
    );
  });

  it('lists only my own reports, with what is sent along', async () => {
    const res = await f.call('GET', '/api/v1/feedback/mine', f.tokens.operator!);
    expect(res.statusCode).toBe(200);
    const body = res.json();
    expect(body.rows.length).toBeGreaterThanOrEqual(1);
    expect(body.rows.every((r: { kind: string }) => r.kind === 'bug')).toBe(true);
    expect(body.context).toMatchObject({ role: 'operator' });
    expect(typeof body.context.plant).toBe('string');
    const board = await f.call('GET', '/api/v1/feedback/mine', f.tokens.board!);
    expect(board.statusCode).toBe(403);
  });
});

describe('filing reports in GitHub', () => {
  it('waits, sending nothing, while no repository or key is set', async () => {
    const gh = fakeGitHub();
    const summary = await sendDueReports({
      pool: f.db.app,
      config: { ...CONFIG, repo: null, token: null },
      now: new Date(),
      fetch: gh.fetch,
      tenantId: A,
    });
    expect(summary.sent).toBe(0);
    expect(summary.held).toBeGreaterThan(0);
    expect(gh.seen).toHaveLength(0);
    expect((await queued()).every((r) => r.status === 'queued')).toBe(true);
  });

  it('never sends to a public repository', async () => {
    await makeDue();
    const gh = fakeGitHub({ private: false });
    const summary = await sendDueReports({
      pool: f.db.app,
      config: CONFIG,
      now: new Date(),
      fetch: gh.fetch,
      tenantId: A,
    });
    expect(summary.sent).toBe(0);
    expect(summary.holdReason).toMatch(/public/);
    expect(gh.seen.map((s) => s.method)).toEqual(['GET']);
    expect((await queued()).every((r) => r.status === 'queued')).toBe(true);
  });

  it('keeps a report for later when GitHub fails, counting the try', async () => {
    await makeDue();
    const gh = fakeGitHub({ failIssue: true });
    const summary = await sendDueReports({
      pool: f.db.app,
      config: CONFIG,
      now: new Date(),
      fetch: gh.fetch,
      tenantId: A,
    });
    expect(summary.failed).toBeGreaterThan(0);
    const rows = await queued();
    expect(rows.every((r) => r.status === 'queued' && r.attempts === 1)).toBe(true);
    expect(rows[0]!.last_error).toMatch(/GitHub issue failed \(HTTP 502\)/);
  });

  it('commits the picture, files the issue, and remembers its number', async () => {
    await makeDue();
    const gh = fakeGitHub();
    const summary = await sendDueReports({
      pool: f.db.app,
      config: CONFIG,
      now: new Date(),
      fetch: gh.fetch,
      tenantId: A,
    });
    expect(summary.failed).toBe(0);
    expect(summary.sent).toBe((await queued()).length);
    const put = gh.seen.find((s) => s.method === 'PUT')!;
    expect(put.url).toMatch(/\/contents\/reports\/\d{4}-\d{2}\/[0-9a-f-]{36}\/1\.png$/);
    expect(put.body).toMatchObject({ branch: 'main', content: PNG.toString('base64') });
    const issue = gh.seen.find((s) => s.url.endsWith('/issues'))!;
    const title = String(issue.body!.title);
    const body = String(issue.body!.body);
    expect(title).toBe('[Problem] The PM page does not scroll on my phone');
    expect(body).toContain('/analytics/pm-dates?month=2026-12');
    expect(body).toContain('@\u200bsomeone');
    expect(body).not.toContain('test-token');
    expect(body).toMatch(
      /!\[Picture 1\]\(https:\/\/github\.com\/acme\/reports\/blob\/main\/reports\//,
    );
    expect(issue.body!.labels).toEqual(['bug', 'from the app', 'staging']);
    expect((await queued()).every((r) => r.status === 'sent')).toBe(true);

    const mine = (await f.call('GET', '/api/v1/feedback/mine', f.tokens.operator!)).json();
    expect(mine.rows[0]).toMatchObject({ state: 'sent' });
    expect(mine.rows[0].number).toBeGreaterThanOrEqual(41);
    expect(JSON.stringify(mine)).not.toContain('github.com');
  });

  it('sends nothing twice', async () => {
    const gh = fakeGitHub();
    const summary = await sendDueReports({
      pool: f.db.app,
      config: CONFIG,
      now: new Date(),
      fetch: gh.fetch,
      tenantId: A,
    });
    expect(summary).toMatchObject({ sent: 0, failed: 0 });
    expect(gh.seen).toHaveLength(0);
  });
});

describe("the demo's nightly rebuild", () => {
  it('carries unsent reports to the new company, under the login of the same sign-in name', async () => {
    const body = report({ description: 'Still waiting for the team' });
    expect((await f.call('POST', '/api/v1/feedback', f.tokens.technician!, body)).statusCode).toBe(
      201,
    );
    const client = await f.admin.connect();
    try {
      const carried = await unsentReports(client, A);
      expect(carried.map((r) => r.description)).toEqual(['Still waiting for the team']);
      expect(carried[0]!.shots[0]!.equals(PNG)).toBe(true);
      // Plant B stands in for the rebuilt company; give it a login of the same name.
      const username = carried[0]!.username!;
      const person = (await client.query('SELECT id FROM person WHERE tenant_id = $1 LIMIT 1', [B]))
        .rows[0].id as string;
      await client.query(
        "INSERT INTO login (tenant_id, person_id, username, password_hash, role) VALUES ($1, $2, $3, 'x', 'technician')",
        [B, person, username],
      );
      expect(await restoreReports(client, B, carried)).toBe(1);
      expect(await restoreReports(client, B, carried)).toBe(0);
      const row = (
        await client.query(
          `SELECT r.status, l.username, cardinality(r.shots) AS shots FROM feedback_report r
             JOIN login l ON l.id = r.reporter_login_id WHERE r.tenant_id = $1 AND r.client_key = $2`,
          [B, body.clientKey],
        )
      ).rows[0];
      expect(row).toEqual({ status: 'queued', username, shots: 1 });
    } finally {
      client.release();
    }
  });
});
