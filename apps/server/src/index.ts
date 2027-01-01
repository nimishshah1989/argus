import { buildApp } from './app.js';
import {
  closeOnSignal,
  createPool,
  limitRequestPool,
  logFatalErrors,
  loggerOptions,
  publicBaseDomainFromEnv,
  releaseFromEnv,
  rateLimitFromEnv,
  type JobRole,
} from './kernel/index.js';
import {
  startJobs,
  startJobWatch,
  reconcileTicket,
  type SlaTicketReconciler,
} from './modules/accountability/index.js';
import {
  aiConfigFromEnv,
  manualAnswerFeature,
  manualHintFeature,
  machinePlateFeature,
  modelLookupFeature,
  startManualJobs,
  envReader,
  diagnosisFeature,
  startAiJobs,
  type AiFeatures,
} from './modules/ai/index.js';
import { setupReadFeature } from './modules/imports/index.js';
import { loadPlantsOnStart, startEngineJobs } from './modules/analytics/index.js';
import { parseSupportKeys } from './modules/identity/index.js';
import { startNotifyJobs, startRegisterJobs } from './modules/notifications/index.js';
import { machinesWithOpenOccurrence, startPmAdvanceJobs } from './modules/pm/index.js';
import { startPlantTaskJobs, startPmJobs } from './modules/tickets/index.js';
import { startSafetyJobs } from './modules/safety/index.js';
import { startFloorJobs } from './modules/floor/index.js';
import { feedbackConfigFromEnv, startFeedbackJobs } from './modules/feedback/index.js';
import { startRetentionJobs } from './retention.js';
import type { PgBoss } from 'pg-boss';

logFatalErrors();

const url = process.env.DATABASE_URL;
if (!url) throw new Error('DATABASE_URL is required');
// Read before anything starts: a SUPPORT_KEYS value that cannot be read stops the server, loudly.
const supportKeys = parseSupportKeys(process.env.SUPPORT_KEYS);

// Background work (jobs, engine, retention) keeps this pool with no statement limit; HTTP requests get their own
// limited pool below, so ROLE=all never puts a long job under the request limit.
const pool = createPool(url);
const role = (process.env.ROLE as JobRole | undefined) ?? 'all';
const runtime: { boss?: PgBoss } = {};
const reconcileForJobs: SlaTicketReconciler = (client, tenantId, ticketId, now) =>
  reconcileTicket(client, { tenantId, ticketId, now, boss: runtime.boss });
const jobs = await startJobs({
  connectionString: url,
  pool,
  role,
  reconcileTicket: reconcileForJobs,
  onBossReady: (boss) => {
    runtime.boss = boss;
  },
});
await startAiJobs(
  jobs.boss,
  {
    pool,
    config: aiConfigFromEnv(process.env),
    features: {
      diagnosis: diagnosisFeature,
      setup_read: setupReadFeature,
      manual_answer: manualAnswerFeature,
      manual_hint: manualHintFeature,
      machine_plate: machinePlateFeature,
      model_lookup: modelLookupFeature,
    } as AiFeatures,
  },
  role,
);
await startManualJobs(jobs.boss, { pool, reader: envReader() }, role);
await startNotifyJobs(jobs.boss, { pool }, role);
await startRegisterJobs(jobs.boss, { pool }, role);
// A machine with an open planned PM date is raised from that date by `pm.advance`, so `pm.generate` skips it (ADR 0095).
await startPmJobs(jobs.boss, { pool, scheduledElsewhere: machinesWithOpenOccurrence }, role);
await startPmAdvanceJobs(jobs.boss, { pool }, role);
// Each repeating plant task's day is raised as its own ticket before the first shift (ADR 0450).
await startPlantTaskJobs(jobs.boss, { pool }, role);
await startEngineJobs(jobs.boss, { pool }, role);
await startRetentionJobs(jobs.boss, { pool }, role);
await startJobWatch(jobs.boss, { pool });
await startSafetyJobs(jobs.boss, { pool }, role);
// Floor Mode alerts: a phone that stopped reporting, left without the exit code, protection off (ADR 0340).
await startFloorJobs(jobs.boss, { pool }, role);
// Reports from inside the app go to GitHub from here, never from a request (ADR 0285).
await startFeedbackJobs(jobs.boss, { pool, config: feedbackConfigFromEnv(process.env) }, role);

if (role === 'worker') {
  console.log('SLA worker started (no HTTP listener)');
  closeOnSignal(async () => {
    await jobs.close();
    await pool.end();
  });
} else {
  const requestPool = limitRequestPool(createPool(url));
  const app = await buildApp({
    pool: requestPool,
    logger: loggerOptions(),
    databaseUrl: url,
    jobBoss: jobs.boss,
    jobsHandle: jobs,
    supportKeys,
    release: releaseFromEnv(process.env),
    rateLimitMax: rateLimitFromEnv(process.env),
    publicBaseDomain: publicBaseDomainFromEnv(process.env),
  });
  const port = Number(process.env.PORT ?? 3001);
  // app.close() stops new requests, waits for those in flight, then its onClose hook stops the job queue.
  closeOnSignal(async () => {
    await app.close();
    await requestPool.end();
    await pool.end();
  });
  await app.listen({ port, host: '0.0.0.0' });
  // Not awaited: the server answers while the plants load; a read that comes first loads its own.
  void loadPlantsOnStart(pool, (error, tenantId) =>
    app.log.error({ err: error, tenantId }, 'plant load on start failed'),
  ).catch((error: unknown) => app.log.error({ err: error }, 'plant load on start failed'));
}
