import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import type { Pool, PoolClient } from 'pg';
import { has, searchScope, type SearchScope } from '@uptimo/domain';
import { searchQuerySchema, type SearchReply } from '@uptimo/shared';
import { contract, fieldProblem, withTenant } from '../../kernel/index.js';
import { requireAuth, searchPeople } from '../identity/index.js';
import {
  actorOf,
  forbidden,
  machineCodes,
  searchMachines,
  searchTerms,
  setting,
  type SearchTerms,
} from '../plant/index.js';
import { machineTicketCounts, searchTickets } from '../tickets/index.js';

interface Ask {
  tenantId: string;
  terms: SearchTerms;
  limit: number;
}

/** The machines found, each with what is open on it and how often it has broken down. */
async function machineHits(client: PoolClient, ask: Ask): Promise<SearchReply['machines']> {
  const rows = await searchMachines(client, ask.tenantId, ask.terms, ask.limit);
  const counts = await machineTicketCounts(
    client,
    ask.tenantId,
    rows.map((row) => row.id),
  );
  return rows.map((row) => ({
    ...row,
    openTickets: counts.get(row.id)?.open ?? 0,
    breakdowns: counts.get(row.id)?.breakdowns ?? 0,
  }));
}

/** The kinds of work this plant has switched on: General Work is found only where the plant uses it. */
async function ticketKinds(client: PoolClient, tenantId: string): Promise<string[]> {
  const features = (await setting(client, tenantId, 'features')) as
    { general?: boolean } | undefined;
  return features?.general === false ? ['stopped', 'support'] : ['stopped', 'support', 'general'];
}

/** The tickets found, each naming its machine by code. */
async function ticketHits(client: PoolClient, ask: Ask): Promise<SearchReply['tickets']> {
  const kinds = await ticketKinds(client, ask.tenantId);
  const rows = await searchTickets(client, ask.tenantId, ask.terms, { kinds, limit: ask.limit });
  const codes = await machineCodes(
    client,
    ask.tenantId,
    rows.flatMap((row) => (row.machine_id ? [row.machine_id] : [])),
  );
  return rows.map((row) => ({
    id: row.id,
    ref: row.ref,
    kind: row.kind,
    status: row.status,
    problem: row.problem,
    machineCode: (row.machine_id && codes.get(row.machine_id)) || null,
    reportedAt: new Date(row.reported_at).toISOString(),
  }));
}

async function find(pool: Pool, ask: Ask, q: string, scopes: SearchScope): Promise<SearchReply> {
  return withTenant(pool, ask.tenantId, async (client) => ({
    q,
    scopes,
    machines: scopes.machines ? await machineHits(client, ask) : [],
    tickets: scopes.tickets ? await ticketHits(client, ask) : [],
    people: scopes.people
      ? await searchPeople(client, ask.tenantId, ask.terms.like, ask.limit)
      : [],
  }));
}

/**
 * `GET /api/v1/search?q=…`: the header search. One read over the caller's own plant, grouped as machines, tickets
 * and people; the role decides which groups are searched (`searchScope`), and a group that is not comes back empty.
 */
async function search(pool: Pool, request: FastifyRequest, reply: FastifyReply): Promise<void> {
  const ctx = await requireAuth(pool, request, reply);
  if (!ctx) return;
  if (!has(actorOf(ctx), 'search.use')) return forbidden(reply);
  const parsed = searchQuerySchema.safeParse(request.query ?? {});
  if (!parsed.success) {
    const { status, body } = fieldProblem(parsed.error);
    reply.code(status).send(body);
    return;
  }
  const { q, limit } = parsed.data;
  const ask = { tenantId: ctx.tenantId, terms: searchTerms(q), limit };
  reply.send(await find(pool, ask, q, searchScope(actorOf(ctx))));
}

export function registerSearchRoutes(app: FastifyInstance, pool: Pool): void {
  app.get('/api/v1/search', contract({ query: searchQuerySchema }), (request, reply) =>
    search(pool, request, reply),
  );
}
