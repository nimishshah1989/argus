import type { FastifyInstance } from 'fastify';
import type { Pool } from 'pg';
import {
  SPARE_FILTERS,
  criticalDecideSchema,
  spareCreateSchema,
  spareLineAddSchema,
  sparePatchSchema,
  sparesPeriodSchema,
  type SpareFilter,
} from '@uptimo/shared';
import { canIssueSpares, canManageSpares, canMoney, canSeeSpares } from '@uptimo/domain';
import { contract, NO_BODY, type AppConfig } from '../../kernel/index.js';
import { actorOf } from '../plant/index.js';
import { registerFileRoutes } from './file-routes.js';
import { analysis, critical, decideCritical } from './insight.js';
import { addLine, ticketProblem, voidLine, type Outcome } from './lines.js';
import { createSpare, patchSpare } from './master.js';
import * as repo from './repo.js';
import { P, guarded, parsed, priced, send } from './route-kit.js';
import { lineView, spareView } from './view.js';

const PICKER_LIMIT = 30;
const LIST_LIMIT = 2000;

/** The list and the picker (the picker asks for a short page), a spare added by hand, a spare edited. */
function registerMaster(app: FastifyInstance, pool: Pool): void {
  app.get(
    `${P}/spares`,
    guarded(pool, canSeeSpares, async ({ ctx, request, reply, tx }) => {
      const query = request.query as { q?: string | string[]; filter?: string; limit?: string };
      const known = (SPARE_FILTERS as readonly string[]).includes(query.filter ?? '');
      const filter = known ? (query.filter as SpareFilter) : 'all';
      // A repeated `q` arrives as a list; the first is the one a person typed.
      const q = String([query.q ?? ''].flat()[0] ?? '').slice(0, 100);
      const limit = query.limit === 'picker' ? PICKER_LIMIT : LIST_LIMIT;
      const body = await tx(async (client) => {
        const { stockAsOf, ...counts } = await repo.spareCounts(client);
        const rows = await repo.listSpares(client, { q, filter, limit });
        return {
          spares: rows.map((row) => priced(ctx, spareView(row))),
          counts,
          stockAsOf: stockAsOf?.toISOString() ?? null,
        };
      });
      reply.send(body);
    }),
  );
  app.post(
    `${P}/spares`,
    contract({ body: spareCreateSchema }),
    guarded(pool, canManageSpares, async ({ ctx, request, reply, tx }) => {
      const body = parsed(reply, spareCreateSchema, request.body);
      if (!body) return;
      const outcome = await tx((client) => createSpare(client, ctx, body));
      send(reply, outcome, (spare) => ({ spare: priced(ctx, spare) }));
    }),
  );
  app.patch(
    `${P}/spares/:id`,
    contract({ body: sparePatchSchema }),
    guarded(
      pool,
      canManageSpares,
      async ({ ctx, request, reply, id, tx }) => {
        const body = parsed(reply, sparePatchSchema, request.body);
        if (!body) return;
        const outcome = await tx((client) => patchSpare(client, ctx, id, body));
        send(reply, outcome, (spare) => ({ spare: priced(ctx, spare) }));
      },
      'spare',
    ),
  );
}

/** A job's spare lines: read, add, withdraw (ADR 0090, point 9: beside the close-out, not inside the command). */
function registerLines(app: FastifyInstance, pool: Pool): void {
  app.get(
    `${P}/tickets/:id/spares`,
    guarded(
      pool,
      canSeeSpares,
      async ({ ctx, reply, id, tx }) => {
        const outcome = await tx(async (client): Promise<Outcome<repo.LineRow[]>> => {
          const problem = await ticketProblem(client, ctx.tenantId, id, false);
          return problem ? { refusal: problem } : { ok: await repo.linesOfTicket(client, id) };
        });
        send(reply, outcome, (rows) => ({ lines: rows.map((row) => priced(ctx, lineView(row))) }));
      },
      'ticket',
    ),
  );
  app.post(
    `${P}/tickets/:id/spares`,
    contract({ body: spareLineAddSchema }),
    guarded(
      pool,
      canIssueSpares,
      async ({ ctx, request, reply, id, tx }) => {
        const body = parsed(reply, spareLineAddSchema, request.body);
        if (!body) return;
        const outcome = await tx((client) => addLine(client, ctx, id, body));
        send(reply, outcome, (line) => ({ line: priced(ctx, line) }));
      },
      'ticket',
    ),
  );
  app.post(
    `${P}/spare-lines/:id/void`,
    NO_BODY,
    guarded(
      pool,
      canIssueSpares,
      async ({ ctx, reply, id, tx }) => {
        const outcome = await tx((client) => voidLine(client, ctx, id));
        send(reply, outcome, (line) => ({ line: priced(ctx, line) }));
      },
      'spare line',
    ),
  );
}

/** The critical list with its open questions, a supervisor's answer, and the analysis of a period. */
function registerInsight(app: FastifyInstance, pool: Pool): void {
  app.get(
    `${P}/spares/critical`,
    guarded(pool, canSeeSpares, async ({ ctx, reply, tx }) => {
      const body = await tx((client) => critical(client));
      reply.send({
        candidates: body.candidates.map((c) => ({ ...c, spare: priced(ctx, c.spare) })),
        list: body.list.map((spare) => priced(ctx, spare)),
      });
    }),
  );
  app.post(
    `${P}/spares/:id/critical`,
    contract({ body: criticalDecideSchema }),
    guarded(
      pool,
      canManageSpares,
      async ({ ctx, request, reply, id, tx }) => {
        const body = parsed(reply, criticalDecideSchema, request.body);
        if (!body) return;
        const outcome = await tx((client) => decideCritical(client, ctx, id, body.critical));
        send(reply, outcome, (spare) => ({ spare: priced(ctx, spare) }));
      },
      'spare',
    ),
  );
  app.get(
    `${P}/spares/analysis`,
    contract({ query: sparesPeriodSchema }),
    guarded(pool, canSeeSpares, async ({ ctx, request, reply, tx }) => {
      const period = parsed(reply, sparesPeriodSchema, request.query);
      if (!period) return;
      const money = canMoney(actorOf(ctx));
      reply.send(await tx((client) => analysis(client, ctx.tenantId, period, money)));
    }),
  );
}

export function registerSparesRoutes(app: FastifyInstance, config: AppConfig): void {
  registerMaster(app, config.pool);
  registerLines(app, config.pool);
  registerFileRoutes(app, config.pool);
  registerInsight(app, config.pool);
}
