import type { Pool, PoolClient } from 'pg';
import { withTenant } from '@uptimo/db';
import { reconcileSlaPolicies } from '../modules/accountability/index.js';
import { DATA_FROM_KEY } from '../modules/analytics/index.js';
import {
  countOtherTenants,
  deleteTenantBySlug,
  hashPassword,
  insertPeople,
  insertSharedLogin,
  insertTenant,
  lockTenantBySlug,
} from '../modules/identity/index.js';
import { importBhavin } from '../modules/imports/index.js';
import { upsertSetting } from '../modules/plant/index.js';
import {
  insertListItems,
  insertMachines,
  insertPmPlans,
  insertSegments,
  insertSettings,
  insertShifts,
  saveMachineModel,
} from '../modules/plant/seed.js';
import { initRefCounters } from '../modules/tickets/index.js';
import { restoreReports, unsentReports, type CarriedReport } from '../modules/feedback/index.js';
import { breakdownLogExport } from './breakdown-log-export.js';
import { demoBreakdowns, type HistorySize } from './demo-breakdowns.js';
import { settingsFor } from './cosmos.js';
import { phoneExport } from './cutover-phone.js';
import { demoLive, type AppBuilder, type LiveReport } from './demo-live.js';
import {
  DEMO_FLOOR_PHONE,
  DEMO_NAME,
  DEMO_PROFILE,
  DEMO_SLUG,
  DEMO_TIME_ZONE,
  TRIAL_PLAN,
  demoPlant,
} from './demo-data.js';
import { demoModels } from './demo-specs.js';
import { withEmergencyLine } from './emergency-line.js';

/**
 * Creates or rebuilds the demo company. It lives in a database of its own: the command refuses a database that
 * holds any other customer, so it can never be created beside a real plant (Nimish, 14 Dec 2026).
 */

const SEGMENT_CODES = ['CNC', 'Conventional', 'Process', 'Utility', 'DG', 'Robot'];
/** Same floor as every login (domain password-rules): short enough to type during a demo (Nimish, 22 Dec 2026). */
const MIN_PASSWORD = 8;
/** The most tickets one phone-export import takes (its payload limit). */
const IMPORT_BATCH = 2000;

export interface DemoOptions {
  /** The plant day the twelve months end on, `YYYY-MM-DD`. */
  asOf: string;
  /** Every demo login's first password. Never in the repo. */
  password: string;
  /** Rebuild a demo company that already exists. */
  reset: boolean;
  /**
   * Add the live state on top of the history: open tickets, spares stock, PM visits and dates, a shared dashboard.
   * Off by default; `pnpm demo:create` and `demo:reset` turn it on. Needs `pools.buildApp`.
   */
  live?: boolean;
  /**
   * A bigger plant for load tests (`pnpm load:plant`): the fleet factor and the days of history. Absent = the demo
   * (36 machines, twelve months). Still invented throughout, and still refused beside any real company.
   */
  size?: HistorySize;
  /**
   * Build a prospect's trial instead of the demo: its own address (`slug`), name and last day. Same invented plant;
   * its logins do not ask for a new password, since the prospect's people share the one they are sent.
   */
  company?: DemoCompany;
}

export interface DemoCompany {
  slug: string;
  name: string;
  /** The last plant day the trial's logins work, `YYYY-MM-DD`. */
  lastDay: string;
}

export interface DemoReport {
  machines: number;
  people: number;
  pmPlans: number;
  tickets: number;
  batchStatus: string;
  /** What the live step added; absent when it was not asked for. */
  live?: LiveReport;
}

/** A day that exists: 2026-02-30 parses, as 2 March, so the day is read back and compared. */
const isRealDay = (day: string): boolean => {
  const at = Date.parse(`${day}T00:00:00Z`);
  return (
    /^\d{4}-\d{2}-\d{2}$/.test(day) &&
    !Number.isNaN(at) &&
    new Date(at).toISOString().startsWith(day)
  );
};

/** The demo's logins are shared with a prospect: never where a real plant's server says it is. */
export function assertDemoAllowed(env: { APP_ENV?: string }, options: DemoOptions): void {
  if (env.APP_ENV === 'staging' || env.APP_ENV === 'production')
    throw new Error(
      `demo: refused on ${env.APP_ENV}; the demo company lives in a database of its own`,
    );
  if (!isRealDay(options.asOf)) throw new Error('demo: --as-of must be a day like 2026-12-17');
  if (options.password.length < MIN_PASSWORD)
    throw new Error(`demo: DEMO_PASSWORD must be at least ${MIN_PASSWORD} characters`);
}

/**
 * A database for the demo holds the demo and prospects' trials of it, nothing else. The demo and its trials are all
 * the same invented plant, so they may sit together; a real customer never may.
 */
async function assertDemoOnly(
  client: PoolClient,
  slug: string,
  reset: boolean,
): Promise<CarriedReport[]> {
  const others = await countOtherTenants(client, [DEMO_SLUG, slug], TRIAL_PLAN);
  if (others > 0)
    throw new Error(
      `demo: this database holds ${others} other ${others === 1 ? 'company' : 'companies'}; nothing was changed. ` +
        'The demo company lives in a database of its own.',
    );
  const existing = await lockTenantBySlug(client, slug);
  if (!existing) return [];
  if (!reset)
    throw new Error(
      slug === DEMO_SLUG
        ? 'demo: the demo company already exists; nothing was changed. Run demo:reset to rebuild it.'
        : `demo: a company at "${slug}" already exists; nothing was changed. Choose another address.`,
    );
  // ADR 0285: reports from the app that have not reached the team yet outlive the rebuild (Bhaven reports from the
  // demo, and it is rebuilt every night). Read under the old company's id, written back under the new one.
  await client.query("SELECT set_config('app.tenant_id', $1, true)", [existing.id]);
  const carried = await unsentReports(client, existing.id);
  await deleteTenantBySlug(client, slug);
  return carried;
}

const companyOf = (options: DemoOptions): { slug: string; name: string; plan?: string } =>
  options.company
    ? {
        slug: options.company.slug,
        name: options.company.name,
        plan: `${TRIAL_PLAN}${options.company.lastDay}`,
      }
    : { slug: DEMO_SLUG, name: DEMO_NAME };

async function writePlant(owner: Pool, options: DemoOptions): Promise<string> {
  const plant = demoPlant(options.asOf, options.size?.times);
  const passwordHash = await hashPassword(options.password);
  const company = companyOf(options);
  const client = await owner.connect();
  try {
    await client.query('BEGIN');
    const carried = await assertDemoOnly(client, company.slug, options.reset);
    const tenantId = await insertTenant(client, {
      slug: company.slug,
      name: company.name,
      language: 'en',
      timeZone: DEMO_TIME_ZONE,
      ...(company.plan && { plan: company.plan }),
    });
    // Row security filters every login but a superuser: name the tenant.
    await client.query("SELECT set_config('app.tenant_id', $1, true)", [tenantId]);
    const segmentIds = await insertSegments(client, tenantId, SEGMENT_CODES);
    await insertMachines(client, tenantId, segmentIds, plant.machines);
    const login = { passwordHash, mustChangePassword: !options.company };
    await insertPeople(client, tenantId, plant.people, login);
    await insertSharedLogin(client, tenantId, { ...DEMO_FLOOR_PHONE, ...login });
    if (carried.length > 0) await restoreReports(client, tenantId, carried);
    await insertListItems(client, tenantId, plant.lists);
    await insertShifts(client, tenantId, plant.shifts);
    // The emergency screens show English and Hindi; Gujarati is for a company that asks (Nimish, 30 Dec).
    const settings = withEmergencyLine(
      settingsFor(plant.teamShifts).map(([key, value]): [string, unknown] =>
        key === 'language' ? [key, 'en'] : [key, value],
      ),
      false,
    );
    // Voice notes are read by Sarvam on the demo as on Cosmos; the server still needs SARVAM_API_KEY, else the
    // phone's own recogniser is used. The demo's speakers are invented and no audio is kept.
    // The invented demo company has agreed to AI too (ADR 0381), so the AI features work once the server has keys;
    // a prospect's trial is a real company and gets no consent it has not signed.
    const consents: [string, unknown][] = [['speech.consent', DEMO_SPEECH_CONSENT]];
    if (!options.company) consents.push(['ai.consent', DEMO_AI_CONSENT]);
    // The demo's money screens value a lost hour at ₹1,000 (Bhaven, 30 Dec); a trial sets its own, from the default.
    const profile: [string, unknown][] = options.company
      ? []
      : [['analytics.profile', DEMO_PROFILE]];
    await insertSettings(client, tenantId, [...settings, ...consents, ...profile]);
    await insertPmPlans(client, tenantId, plant.pmPlans, DEMO_TIME_ZONE);
    // ADR 0280: invented maker specs per CNC model, so Capacity by size has something to show.
    for (const model of demoModels(plant.machines, `${options.asOf}T09:00:00.000Z`))
      await saveMachineModel(client, { ...model, tenantId, loginId: null });
    await initRefCounters(client, tenantId);
    await client.query('COMMIT');
    return tenantId;
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}

/** `owner` creates the company (the migration login); `app` loads its tickets the way a real import does. */
/** The demo company has agreed to voice notes (ADR 0105 consent shape); recordings are not kept. */
const DEMO_SPEECH_CONSENT = {
  status: 'granted',
  signedOn: '2026-12-22',
  keepAudio: false,
} as const;

/**
 * The invented demo company's AI consent: no letter exists, so the file and the recorder are fixed made-up ids and the
 * wording version says so. Never copied to a real company (`pnpm ai:consent` records those, with the signed letter).
 */
const DEMO_AI_CONSENT = {
  status: 'granted',
  signedOn: '2026-12-30',
  fileId: '00000000-0000-4000-8000-00000000d3e0',
  wordingVersion: 'demo-invented',
  recordedByLoginId: '00000000-0000-4000-8000-00000000d3e0',
} as const;

export async function createDemo(
  pools: { owner: Pool; app: Pool; buildApp?: AppBuilder },
  options: DemoOptions,
): Promise<DemoReport> {
  const plant = demoPlant(options.asOf, options.size?.times);
  const tenantId = await writePlant(pools.owner, options);
  try {
    const report = await loadHistory(pools.app, tenantId, options, plant);
    if (options.live && report.batchStatus === 'done') {
      if (!pools.buildApp) throw new Error('demo: the live state needs the app to call (buildApp)');
      report.live = await demoLive({ build: pools.buildApp, pool: pools.app, tenantId }, options);
    }
    return report;
  } catch (error) {
    // The company is committed before its history loads (two logins): a half-built one is taken away again.
    await deleteTenantBySlug(pools.owner, companyOf(options).slug);
    throw error;
  }
}

async function loadHistory(
  app: Pool,
  tenantId: string,
  options: DemoOptions,
  plant: ReturnType<typeof demoPlant>,
): Promise<DemoReport> {
  const rows = demoBreakdowns(options.asOf, options.size);
  const days = options.size?.days ?? 365;
  const firstDay = new Date(Date.parse(`${options.asOf}T00:00:00Z`) - days * 86_400_000)
    .toISOString()
    .slice(0, 10);
  await withTenant(app, tenantId, (tx) => upsertSetting(tx, tenantId, DATA_FROM_KEY, firstDay));
  const { maintenanceCodes } = breakdownLogExport({ breakdowns: [] }).aliases;
  // One import takes at most IMPORT_BATCH tickets; a load-test plant's history goes in as several batches.
  let imported = 0;
  let batchStatus = 'done';
  for (let at = 0; at < rows.length && batchStatus === 'done'; at += IMPORT_BATCH) {
    const part = rows.slice(at, at + IMPORT_BATCH);
    const { stats } = await importBhavin(app, tenantId, phoneExport(part, maintenanceCodes), {
      timeZone: DEMO_TIME_ZONE,
      afterImport: (client, id) => reconcileSlaPolicies(client, id),
    });
    imported += stats.imported;
    batchStatus = stats.status;
  }
  return {
    machines: plant.machines.length,
    people: plant.people.length,
    pmPlans: plant.pmPlans.length,
    tickets: imported,
    batchStatus,
  };
}

export function demoLines(report: DemoReport, company?: DemoCompany): string[] {
  const { live } = report;
  return [
    company ? `company: ${company.name} (${company.slug})` : `company: ${DEMO_NAME} (${DEMO_SLUG})`,
    `machines: ${report.machines}`,
    `people with a login: ${report.people}`,
    `PM plans: ${report.pmPlans}`,
    `breakdowns in the history: ${report.tickets} (batch ${report.batchStatus})`,
    ...(live
      ? [
          `open tickets: ${live.openTickets}`,
          `spares with stock and price: ${live.spares}`,
          `PM visits done in six months: ${live.pmVisits}; PM dates planned: ${live.pmPlanned}`,
          `shared dashboards: ${live.dashboards}`,
        ]
      : []),
  ];
}
