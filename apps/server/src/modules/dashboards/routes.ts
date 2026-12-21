import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import type { Pool, PoolClient } from 'pg';
import {
  LOGIN_ROLES,
  dashboardCreateSchema,
  dashboardUpdateSchema,
  roleDashboardSchema,
} from '@uptimo/shared';
import { has, type Role } from '@uptimo/domain';
import { maySetRoleDashboards } from '@uptimo/domain/widgets';
import {
  contract,
  fieldProblem,
  idOrNotFound,
  NO_BODY,
  refuse,
  withTenant,
  type AuthContext,
} from '../../kernel/index.js';
import { requireAuth } from '../identity/index.js';
import {
  changeDashboard,
  createDashboard,
  listDashboards,
  listRoleDashboards,
  removeDashboard,
  resetDashboard,
  resetRoleDashboard,
  setRoleDashboard,
  type Outcome,
  type Reader,
} from './service.js';

const P = '/api/v1/dashboards';

const readerOf = (ctx: AuthContext): Reader => ({
  tenantId: ctx.tenantId,
  loginId: ctx.loginId,
  personId: ctx.personId,
  role: ctx.role as Role,
  supportGrantId: ctx.supportGrantId,
});

/** Sends what a write decided: its refusal, or `body(ok)`. */
function send<T>(reply: FastifyReply, outcome: Outcome<T>, body: (ok: T) => unknown): void {
  if ('refusal' in outcome) reply.code(outcome.refusal.status).send(outcome.refusal.body);
  else reply.send(body(outcome.ok));
}

/** The role in the path, or a 404: a word that is no role names no dashboard. */
function roleOr404(reply: FastifyReply, raw: string): Role | null {
  if ((LOGIN_ROLES as readonly string[]).includes(raw)) return raw as Role;
  const { status, body } = refuse(404, 'not_found', 'Unknown role', 'role');
  reply.code(status).send(body);
  return null;
}

/** One signed-in call inside the plant's transaction; with `admin`, only for whoever sets a role's dashboard. */
type Within = <T>(
  request: FastifyRequest,
  reply: FastifyReply,
  work: (tx: PoolClient, reader: Reader) => Promise<T>,
  admin?: boolean,
) => Promise<T | undefined>;

const withinPlant =
  (pool: Pool): Within =>
  async (request, reply, work, admin = false) => {
    const ctx = await requireAuth(pool, request, reply);
    if (!ctx) return undefined;
    const reader = readerOf(ctx);
    if (!admin && !has({ role: reader.role, grants: ctx.grants }, 'dashboards.use')) {
      const { status, body } = refuse(403, 'forbidden', 'Your role has no dashboards');
      reply.code(status).send(body);
      return undefined;
    }
    if (admin && !maySetRoleDashboards(reader.role)) {
      const { status, body } = refuse(403, 'forbidden', 'Only an admin sets a role’s dashboard');
      reply.code(status).send(body);
      return undefined;
    }
    return withTenant(pool, ctx.tenantId, (tx) => work(tx, reader));
  };

/** A person's own dashboards: read everything they may open, make one, change it, reset it, delete it. */
function registerPersonalRoutes(app: FastifyInstance, within: Within): void {
  app.get(P, async (request, reply) => {
    const found = await within(request, reply, listDashboards);
    if (found) reply.send(found);
  });

  app.post(P, contract({ body: dashboardCreateSchema }), async (request, reply) => {
    const parsed = dashboardCreateSchema.safeParse(request.body);
    const outcome = await within(request, reply, async (tx, reader) =>
      parsed.success
        ? createDashboard(tx, reader, parsed.data)
        : { refusal: fieldProblem(parsed.error) },
    );
    if (outcome) send(reply, outcome, (ok) => ok);
  });

  app.put(`${P}/:id`, contract({ body: dashboardUpdateSchema }), async (request, reply) => {
    const { id } = request.params as { id: string };
    const parsed = dashboardUpdateSchema.safeParse(request.body);
    const outcome = await within(request, reply, async (tx, reader) => {
      if (!idOrNotFound(reply, id, 'dashboard')) return null;
      return parsed.success
        ? changeDashboard(tx, reader, id, parsed.data)
        : { refusal: fieldProblem(parsed.error) };
    });
    if (outcome) send(reply, outcome, (ok) => ok);
  });

  app.delete(`${P}/:id`, async (request, reply) => {
    const { id } = request.params as { id: string };
    const outcome = await within(request, reply, async (tx, reader) =>
      idOrNotFound(reply, id, 'dashboard') ? removeDashboard(tx, reader, id) : null,
    );
    if (outcome) send(reply, outcome, () => ({ ok: true }));
  });

  app.post(`${P}/:id/reset`, NO_BODY, async (request, reply) => {
    const { id } = request.params as { id: string };
    const outcome = await within(request, reply, async (tx, reader) =>
      idOrNotFound(reply, id, 'dashboard') ? resetDashboard(tx, reader, id) : null,
    );
    if (outcome) send(reply, outcome, (ok) => ok);
  });
}

/** What each role opens to in this plant: the admin lists them, saves one, or goes back to the one in code. */
function registerRoleRoutes(app: FastifyInstance, within: Within): void {
  app.get(`${P}/roles`, async (request, reply) => {
    const found = await within(request, reply, listRoleDashboards, true);
    if (found) reply.send(found);
  });

  app.put(
    `${P}/roles/:role`,
    contract({ body: roleDashboardSchema, params: { role: LOGIN_ROLES } }),
    async (request, reply) => {
      const parsed = roleDashboardSchema.safeParse(request.body);
      const work = async (tx: PoolClient, reader: Reader) => {
        const role = roleOr404(reply, (request.params as { role: string }).role);
        if (!role) return null;
        return parsed.success
          ? setRoleDashboard(tx, reader, role, parsed.data.items)
          : { refusal: fieldProblem(parsed.error) };
      };
      const outcome = await within(request, reply, work, true);
      if (outcome) send(reply, outcome, (ok) => ok);
    },
  );

  app.delete(
    `${P}/roles/:role`,
    contract({ params: { role: LOGIN_ROLES } }),
    async (request, reply) => {
      const work = async (tx: PoolClient, reader: Reader) => {
        const role = roleOr404(reply, (request.params as { role: string }).role);
        return role ? resetRoleDashboard(tx, reader, role) : null;
      };
      const outcome = await within(request, reply, work, true);
      if (outcome) send(reply, outcome, (ok) => ok);
    },
  );
}

/**
 * The dashboards routes (ADR 0120, ADR 0121). Every signed-in login reads `GET /dashboards`: what comes back is cut
 * to the cards its role may see, so the route needs no gate of its own. A person changes only their own dashboards;
 * another person's is "not found". The role routes are the admin's.
 */
export function registerDashboardRoutes(app: FastifyInstance, pool: Pool): void {
  const within = withinPlant(pool);
  registerPersonalRoutes(app, within);
  registerRoleRoutes(app, within);
}
