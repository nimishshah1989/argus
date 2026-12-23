import type { Pool } from 'pg';
import { alarmLine, withTenant } from '../../kernel/index.js';
import { jobTenantIds, peopleByIds, tenantInfo } from '../identity/index.js';
import { isConfigured, type FeedbackConfig } from './config.js';
import { createGitHub, type Fetch, type GitHub } from './github.js';
import { issueBody, issueLabels, issueTitle, retryAfterMs, shotPath } from './issue.js';
import {
  anyDue,
  claimDue,
  deferAll,
  markFailed,
  markSent,
  stuckReports,
  type DueReport,
} from './repo.js';

/** Reports one run sends per plant; the rest go on the next run, two minutes later. */
const PER_RUN = 10;
/** How long reports wait when nothing can be sent (no key, a public repository): checked again after this. */
const HOLD_MS = 30 * 60_000;
/** A report older than this, with a key set, is stuck: a dead key, a public repository, GitHub refusing. */
const STUCK_MS = 60 * 60_000;

export interface SendDeps {
  pool: Pool;
  config: FeedbackConfig;
  now: Date;
  /** A stand-in for GitHub's API in tests. */
  fetch?: Fetch;
  /** One plant only; every plant by default. */
  tenantId?: string;
}

export interface SendSummary {
  sent: number;
  failed: number;
  held: number;
  /** Why nothing was sent, when nothing could be. */
  holdReason: string | null;
}

/** Decides once per run whether anything may go: a key, a repository, and that repository private. */
async function gate(
  deps: SendDeps,
): Promise<{ github: GitHub; branch: string } | { reason: string }> {
  const { config } = deps;
  if (!isConfigured(config) || !config.repo || !config.token)
    return { reason: 'No GitHub repository or key is set on the server' };
  const github = createGitHub({ ...config.repo, token: config.token, fetch: deps.fetch });
  try {
    const repo = await github.repository();
    if (!repo.private)
      return { reason: 'The GitHub repository is public; reports wait until it is private' };
    return { github, branch: config.branch ?? repo.defaultBranch };
  } catch (error) {
    return { reason: error instanceof Error ? error.message : 'GitHub did not answer' };
  }
}

async function sendOne(
  github: GitHub,
  branch: string,
  report: DueReport,
  around: { plant: string; timeZone: string; reporterName: string | null; environment: string },
): Promise<{ number: number; url: string }> {
  const shots: string[] = [];
  for (const [i, bytes] of report.shots.entries()) {
    const path = shotPath(report.id, report.createdAt, i + 1, report.shotTypes[i] ?? 'image/jpeg');
    shots.push(
      await github.putFile(
        path,
        bytes,
        `Picture ${i + 1} of report ${report.id.slice(0, 8)}`,
        branch,
      ),
    );
  }
  return github.createIssue({
    title: issueTitle(report.kind, report.description),
    body: issueBody({ ...report, ...around, shots }),
    labels: issueLabels(report.kind, around.environment),
  });
}

/** One plant's due reports, each in its own transaction so one failure never holds back the others. */
async function sendPlant(
  deps: SendDeps,
  tenantId: string,
  open: { github: GitHub; branch: string } | { reason: string },
  summary: SendSummary,
): Promise<void> {
  const { pool, now } = deps;
  if (!(await withTenant(pool, tenantId, (tx) => anyDue(tx, tenantId, now)))) return;
  if ('reason' in open) {
    summary.held += await withTenant(pool, tenantId, (tx) =>
      deferAll(
        tx,
        { tenantId, now },
        { reason: open.reason, next: new Date(now.getTime() + HOLD_MS) },
      ),
    );
    return;
  }
  for (let i = 0; i < PER_RUN; i++) {
    const done = await withTenant(pool, tenantId, async (tx) => {
      const [report] = await claimDue(tx, tenantId, now, 1);
      if (!report) return false;
      const info = await tenantInfo(tx, tenantId);
      const person = report.personId
        ? (await peopleByIds(tx, tenantId, [report.personId]))[0]
        : undefined;
      try {
        const issue = await sendOne(open.github, open.branch, report, {
          plant: info.name,
          timeZone: info.time_zone,
          reporterName: person?.name ?? null,
          environment: deps.config.environment,
        });
        await markSent(tx, { tenantId, id: report.id, now }, issue);
        summary.sent += 1;
      } catch (error) {
        const message = error instanceof Error ? error.message : 'GitHub failed';
        const next = new Date(now.getTime() + retryAfterMs(report.attempts + 1));
        await markFailed(tx, { tenantId, id: report.id, now }, { error: message, next });
        summary.failed += 1;
      }
      return true;
    });
    if (!done) return;
  }
}

/** Sends what is due, for every plant (or one). Never throws for GitHub's sake: a failure is a report's retry. */
export async function sendDueReports(deps: SendDeps): Promise<SendSummary> {
  const summary: SendSummary = { sent: 0, failed: 0, held: 0, holdReason: null };
  const tenants = deps.tenantId ? [deps.tenantId] : await jobTenantIds(deps.pool);
  let open: Awaited<ReturnType<typeof gate>> | null = null;
  for (const tenantId of tenants) {
    // Ask GitHub only when some plant has something to send.
    if (!(await withTenant(deps.pool, tenantId, (tx) => anyDue(tx, tenantId, deps.now)))) continue;
    open ??= await gate(deps);
    if ('reason' in open) summary.holdReason = open.reason;
    await sendPlant(deps, tenantId, open, summary);
  }
  if (hourly(deps.now)) await raiseStuck(deps, tenants);
  return summary;
}

/** The run in the first two minutes of each hour (the job runs every two minutes). */
const hourly = (now: Date): boolean => now.getUTCMinutes() < 2;

/**
 * Once an hour, one alarm line per plant whose reports have waited over an hour although a key is set, so a
 * dead key or a public repository does not go unseen. Before the key is set waiting is expected: no alarm.
 */
async function raiseStuck(deps: SendDeps, tenants: readonly string[]): Promise<void> {
  if (!isConfigured(deps.config)) return;
  const before = new Date(deps.now.getTime() - STUCK_MS);
  for (const tenantId of tenants) {
    const stuck = await withTenant(deps.pool, tenantId, (tx) => stuckReports(tx, tenantId, before));
    if (stuck.count > 0)
      alarmLine('reports-stuck', {
        job: 'feedback.send',
        tenantId,
        count: stuck.count,
        error: stuck.lastError,
      });
  }
}
