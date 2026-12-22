import type { FastifyInstance } from 'fastify';
import type { Pool } from 'pg';
import { addMonths, canAnalytics, canManageManuals } from '@uptimo/domain';
import { capacityOf } from '@uptimo/domain/capacity';
import {
  capacityQuerySchema,
  modelKey,
  type CapacityReply,
  type MachineModelPage,
} from '@uptimo/shared/machine-specs';
import { refuse, contract, withTenant } from '../../kernel/index.js';
import { personCode, personNames, requireAuth } from '../identity/index.js';
import {
  actorOf,
  forbidden,
  machineModelByKey,
  machineModels,
  modelReply,
  modelSheets,
  plantToday,
} from '../plant/index.js';
import { engineDataNow } from './engine-data-cache.js';
import { readProfile } from './profile.js';

/** The day after `date`, so a span of n months back ends today and starts the day after the same date n months ago. */
const dayAfter = (date: string): string =>
  new Date(Date.parse(`${date}T00:00:00Z`) + 86_400_000).toISOString().slice(0, 10);

/**
 * The fleet by size and the capacity at risk (ADR 0280). `GET /api/v1/capacity?months=1|3|12` (3 when not asked):
 * every machine not scrapped with the model its `model` text matched, the plant's models and their confirmed specs,
 * each kind's sizes largest first with the machines that can take that size and the breakdown and PM hours lost in
 * the span, and the open breakdowns ranked by how few running machines could take their work. Readers of the figures
 * read it (`canAnalytics`); whoever may keep machine documents may edit specs (`may.edit`).
 *
 * `GET /api/v1/machine-models/:key`: one model's page, its saved specs (null before any are saved), its machines and
 * the PDFs kept on them that its sheet may be read from.
 */
type Ctx = NonNullable<Awaited<ReturnType<typeof requireAuth>>>;

async function capacityReply(pool: Pool, ctx: Ctx, months: number): Promise<CapacityReply> {
  return withTenant(pool, ctx.tenantId, async (tx) => {
    const asOf = await plantToday(tx, ctx.tenantId);
    const from = dayAfter(addMonths(asOf, -months) ?? asOf);
    const [data, profile, rows, names] = await Promise.all([
      engineDataNow(tx, ctx.tenantId),
      readProfile(tx, ctx.tenantId),
      machineModels(tx),
      personNames(tx, ctx.tenantId),
    ]);
    const models = rows.map((row) => modelReply(row, (id) => names.get(personCode(id)) ?? null));
    const capacity = capacityOf({
      data,
      models,
      annualHours: profile.prodHrsPerDay * profile.workDaysPerYear,
      period: { from, to: asOf },
    });
    return {
      asOf,
      from,
      months,
      models,
      ...capacity,
      may: { edit: canManageManuals(actorOf(ctx)) },
    };
  });
}

async function modelPage(pool: Pool, ctx: Ctx, key: string): Promise<MachineModelPage> {
  return withTenant(pool, ctx.tenantId, async (tx) => {
    const [data, row, names] = await Promise.all([
      engineDataNow(tx, ctx.tenantId),
      machineModelByKey(tx, key),
      personNames(tx, ctx.tenantId),
    ]);
    const model = row ? modelReply(row, (id) => names.get(personCode(id)) ?? null) : null;
    const { machines } = capacityOf({
      data,
      models: model ? [model] : [],
      annualHours: 0,
      period: { from: '2000-01-01', to: '2000-01-01' },
    });
    // Before any spec is saved, the model's machines are the ones whose model text spells this key.
    const own = machines.filter((m) => (model ? m.modelKey === key : modelKey(m.model) === key));
    return {
      model,
      name: model?.name ?? own.find((m) => m.model)?.model?.trim() ?? key,
      machines: own,
      sheets: await modelSheets(tx, own),
      may: { edit: canManageManuals(actorOf(ctx)) },
    };
  });
}

export function registerCapacityRoutes(app: FastifyInstance, pool: Pool): void {
  app.get('/api/v1/capacity', contract({ query: capacityQuerySchema }), async (request, reply) => {
    const ctx = await requireAuth(pool, request, reply);
    if (!ctx) return;
    if (!canAnalytics(actorOf(ctx))) return forbidden(reply);
    const parsed = capacityQuerySchema.safeParse(request.query);
    if (!parsed.success) {
      const { status, body } = refuse(422, 'validation', 'Choose 1, 3 or 12 months', 'months');
      return reply.code(status).send(body);
    }
    reply.send(await capacityReply(pool, ctx, Number(parsed.data.months ?? '3')));
  });

  app.get('/api/v1/machine-models/:key', async (request, reply) => {
    const ctx = await requireAuth(pool, request, reply);
    if (!ctx) return;
    if (!canAnalytics(actorOf(ctx))) return forbidden(reply);
    const key = (request.params as { key: string }).key;
    if (!/^[A-Z0-9]{1,80}$/.test(key)) {
      const { status, body } = refuse(404, 'not_found', 'Unknown model', 'key');
      return reply.code(status).send(body);
    }
    reply.send(await modelPage(pool, ctx, key));
  });
}
