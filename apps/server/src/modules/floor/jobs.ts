import { createHash } from 'node:crypto';
import type { Pool, PoolClient } from 'pg';
import type { PgBoss } from 'pg-boss';
import type { FloorLivePerson } from '@uptimo/shared';
import { alertable } from '@uptimo/domain/floor';
import { logFailures, withTenant, type JobRole } from '../../kernel/index.js';
import { jobTenantIds, peopleInRoles } from '../identity/index.js';
import { notify } from '../notifications/index.js';
import { livePeople } from './live.js';
import { alertLines, insertLines, linkedPhones, type NewLine } from './repo.js';
import { loadRules } from './service.js';

/**
 * The Floor Mode watch (ADR 0340), every minute: a phone that stopped reporting, a shift ended without the exit code,
 * or protection switched off sends one alert per person per problem to the people the plant chose, and writes it in
 * the person's log. When the problem goes away (the phone reports again) the log says so; nobody is woken for that.
 */
export const FLOOR_WATCH_QUEUE = 'floor.watch';
export const FLOOR_WATCH_CRON = '* * * * *';

/** A stable id for "this problem of this person, since then": the same alert is never written twice. */
export function alertId(personId: string, status: string, since: string | null): string {
  const h = createHash('sha256')
    .update(`floor-alert:${personId}:${status}:${since ?? ''}`)
    .digest('hex');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-4${h.slice(13, 16)}-8${h.slice(17, 20)}-${h.slice(20, 32)}`;
}

const line = (
  personId: string,
  id: string,
  type: string,
  at: { now: Date; data: Record<string, unknown> },
): NewLine => ({
  id,
  personId,
  phoneId: null,
  source: 'server',
  type,
  at: at.now,
  receivedAt: at.now,
  delayed: false,
  elapsedMs: null,
  bootId: null,
  data: at.data,
});

interface Open {
  status: string;
  since: string | null;
}

/** Each person's alert still standing: the last alert line of the past 36 h, unless it was cleared. */
async function openAlerts(tx: PoolClient, tenantId: string, now: Date): Promise<Map<string, Open>> {
  const open = new Map<string, Open>();
  for (const a of await alertLines(tx, tenantId, new Date(now.getTime() - 36 * 3600_000))) {
    if (a.type === 'alert_sent')
      open.set(a.personId, {
        status: String(a.data.status),
        since: (a.data.since as string) ?? null,
      });
    else open.delete(a.personId);
  }
  return open;
}

interface Watch {
  tx: PoolClient;
  boss: PgBoss | null;
  tenantId: string;
  now: Date;
  recipients: string[];
}

/** One person's alert step: clear a standing alert that no longer holds, send a new one. Returns [sent, cleared]. */
async function step(
  w: Watch,
  row: FloorLivePerson,
  was: Open | undefined,
  alert: boolean,
): Promise<[number, number]> {
  const same = was !== undefined && was.status === row.status && was.since === row.since;
  let cleared = 0;
  if (was && (!alert || !same)) {
    const data = { status: was.status, now: row.status };
    await insertLines(w.tx, w.tenantId, [
      line(row.personId, crypto.randomUUID(), 'alert_cleared', { now: w.now, data }),
    ]);
    cleared = 1;
  }
  if (!alert || same) return [0, cleared];
  const id = alertId(row.personId, row.status, row.since);
  const to = w.recipients.filter((p) => p !== row.personId);
  const data = { status: row.status, since: row.since, told: to.length };
  const added = await insertLines(w.tx, w.tenantId, [
    line(row.personId, id, 'alert_sent', { now: w.now, data }),
  ]);
  if (added.size === 0) return [0, cleared];
  if (to.length > 0)
    await notify(w.tx, w.boss, {
      tenantId: w.tenantId,
      to,
      kind: 'floor.alert',
      dedupeKey: `floor:${id}`,
      now: w.now,
    });
  return [1, cleared];
}

export async function watchTenant(
  tx: PoolClient,
  boss: PgBoss | null,
  tenantId: string,
  now: Date,
): Promise<{ sent: number; cleared: number }> {
  if ((await linkedPhones(tx, tenantId)).length === 0) return { sent: 0, cleared: 0 };
  const rules = await loadRules(tx, tenantId);
  const { rows } = await livePeople(tx, tenantId, now, rules);
  const open = await openAlerts(tx, tenantId, now);
  const w: Watch = {
    tx,
    boss,
    tenantId,
    now,
    recipients: await peopleInRoles(tx, tenantId, rules.alertRoles),
  };
  let sent = 0;
  let cleared = 0;
  for (const row of rows) {
    const [s, c] = await step(w, row, open.get(row.personId), alertable(row.status, rules));
    sent += s;
    cleared += c;
  }
  return { sent, cleared };
}

export interface FloorJobDeps {
  pool: Pool;
  now?: () => Date;
}

export async function runFloorWatch(pool: Pool, boss: PgBoss | null, now: Date) {
  let sent = 0;
  let cleared = 0;
  for (const tenantId of await jobTenantIds(pool)) {
    const r = await withTenant(pool, tenantId, (tx) => watchTenant(tx, boss, tenantId, now));
    sent += r.sent;
    cleared += r.cleared;
  }
  return { sent, cleared };
}

/** The watch queue for every role and, unless the role is `api`, its worker and schedule. */
export async function startFloorJobs(
  boss: PgBoss,
  deps: FloorJobDeps,
  role: JobRole,
): Promise<void> {
  if (!(await boss.getQueue(FLOOR_WATCH_QUEUE)))
    await boss.createQueue(FLOOR_WATCH_QUEUE, {
      policy: 'singleton',
      retryLimit: 0,
      expireInSeconds: 300,
    });
  if (role === 'api') return;
  const now = deps.now ?? (() => new Date());
  await boss.work(
    FLOOR_WATCH_QUEUE,
    { batchSize: 1, pollingIntervalSeconds: 15 },
    logFailures(FLOOR_WATCH_QUEUE, async ([job]) => {
      if (!job) return;
      const summary = await runFloorWatch(deps.pool, boss, now());
      if (summary.sent + summary.cleared > 0)
        console.log(JSON.stringify({ job: FLOOR_WATCH_QUEUE, ...summary }));
      return summary;
    }),
  );
  await boss.schedule(FLOOR_WATCH_QUEUE, FLOOR_WATCH_CRON, {}, { tz: 'UTC' });
}
