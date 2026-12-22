import type { Pool } from 'pg';
import type { AppConfig } from '../kernel/index.js';
import { MIN_SIZE, type WidgetKind } from '@uptimo/domain/widgets';
import type { DashboardItem } from '@uptimo/shared';
import {
  liveClient,
  type Injector,
  type LiveClient,
  type LiveContext,
} from './demo-live-client.js';
import { pmHistory, pmPlanned } from './demo-live-pm.js';
import { loadSpares } from './demo-live-spares.js';
import { openTickets, worstMachines } from './demo-live-tickets.js';

/**
 * The demo company's live state, on top of its twelve months of closed history: open breakdowns in every state, a
 * spares store with stock and prices, preventive maintenance done and planned, and a shared dashboard.
 *
 * It is written by calling the app's own routes in-process, as the demo's own people, so every event, SLA clock,
 * figure and audit entry is the one real use would have made. Nothing here writes a table directly. Times count back
 * from the machine's clock (`now`); the demo is rebuilt each night, so "now" is the plant's day.
 *
 * Not built, because the server has no module for it yet: chat threads and the roster/planner positions (the tables
 * exist, migration 0017, but there is no route or published interface to write them through).
 */

export interface LiveOptions {
  /** The plant day the twelve months end on. */
  asOf: string;
  /** Every demo login's password, used to sign the demo's people in. */
  password: string;
  /** The company the live state goes to; the demo's own when absent. */
  company?: { slug: string };
}

export interface LiveReport {
  spares: number;
  openTickets: number;
  pmVisits: number;
  pmPlanned: number;
  dashboards: number;
}

const SLA = [
  ['S1', 10, 120, 60],
  ['S2', 20, 240, 120],
  ['S3', 30, 480, 240],
  ['S4', 60, 1440, null],
] as const;

/** The plant day of `now` on the India clock (no daylight saving). */
const plantDay = (now: Date): string =>
  new Date(now.getTime() + 330 * 60_000).toISOString().slice(0, 10);

const card = (widget: string, shape: WidgetKind, x: number, y = 0): DashboardItem => ({
  widget,
  shape,
  scope: {},
  ...MIN_SIZE[shape],
  x,
  y,
});

async function machinesOf(client: LiveClient): Promise<Map<string, string>> {
  const config = await client.call<{ machines: Array<{ id: string; code: string }> }>(
    'admin',
    'GET',
    '/api/v1/config',
  );
  return new Map(config.machines.map((m) => [m.code, m.id]));
}

/** Targets the plant's clocks run to, and the two machines that stop the most are the ones that cannot stop. */
async function plantRules(ctx: LiveContext, worst: readonly string[]): Promise<void> {
  const { client, machines } = ctx;
  await client.call('admin', 'PUT', '/api/v1/settings/sla-policies', {
    policies: SLA.map(([severity, ack, restore, handback]) => ({
      severity,
      ackMinutes: ack,
      restoreMinutes: restore,
      pauseMaxMinutes: null,
      handbackMinutes: handback,
      businessHoursOnly: false,
    })),
  });
  for (const code of worst.slice(0, 2))
    await client.call('admin', 'PUT', `/api/v1/machines/${machines.get(code)}/criticality`, {
      criticality: 'A',
    });
}

/** The maintenance head's morning board, shared with production's supervisors and the plant head. */
async function morningDashboard(client: LiveClient): Promise<number> {
  const made = await client.call<{ id: string }>('tarak', 'POST', '/api/v1/dashboards', {
    name: 'Morning view',
    items: [
      card('live.still-open', 'number', 0),
      card('figure.money-matters', 'number', 3),
      card('figure.dashboard.fleet-availability', 'number', 6),
      card('figure.a3-mttr-mtbf', 'ranked', 0, 1),
      card('insight.first-fix', 'finding', 4, 1),
    ],
    isDefault: true,
  });
  await client.call('tarak', 'PUT', `/api/v1/dashboards/${made.id}`, {
    sharedWith: ['supervisor', 'plant_head'],
  });
  return 1;
}

/** The server as a caller sees it. The command passes `buildApp`: a seed may not import the app itself. */
export interface LiveApp extends Injector {
  close: () => Promise<unknown>;
}
export type AppBuilder = (config: AppConfig) => Promise<LiveApp>;

export async function demoLive(
  target: { build: AppBuilder; pool: Pool; tenantId: string },
  options: LiveOptions,
  now: Date = new Date(),
): Promise<LiveReport> {
  const { build, pool, tenantId } = target;
  const app = await build({ pool, logger: false, rateLimitMax: 1_000_000 });
  try {
    const client = liveClient(app, options.password, options.company?.slug);
    const ctx: LiveContext = {
      pool,
      tenantId,
      client,
      machines: await machinesOf(client),
      asOf: options.asOf,
      now,
      today: plantDay(now),
    };
    const worst = worstMachines(options.asOf);
    await plantRules(ctx, worst);
    // The stores' stock file is dated before the day's first issue; a demo built for a day ahead of the clock is clamped.
    const stockAsOf = new Date(
      Math.min(Date.parse(`${options.asOf}T00:00:00+05:30`), now.getTime() - 30 * 60_000),
    );
    const spares = await loadSpares(client, stockAsOf);
    const tickets = await openTickets(ctx, worst, spares);
    const visits = await pmHistory(ctx);
    const planned = await pmPlanned(ctx);
    return {
      spares: spares.size,
      openTickets: tickets.length,
      pmVisits: visits,
      pmPlanned: planned,
      dashboards: await morningDashboard(client),
    };
  } finally {
    await app.close();
  }
}
