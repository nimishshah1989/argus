import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import type { Pool } from 'pg';
import { NO_BODY, withTenant } from '../../kernel/index.js';
import { requireAuth } from '../identity/index.js';
import { listen, type LiveEvent } from './live.js';
import { readerOf, refusalOf } from './routes.js';
import { delivered } from './signals.js';

const P = '/api/v1/conversation';
/** A comment line this often keeps the proxy and the phone's network from closing a quiet stream. */
const KEEP_ALIVE_MS = 25_000;

/**
 * The live stream (ADR 0128): `GET /conversation/stream` stays open and sends one `data:` line per event for the
 * signed-in person. The phone reads the chat again with the ordinary routes, so the stream never carries text.
 */
async function stream(pool: Pool, request: FastifyRequest, reply: FastifyReply) {
  const ctx = await requireAuth(pool, request, reply);
  if (!ctx) return;
  const refusal = refusalOf(ctx);
  if (refusal) return reply.code(refusal.status).send(refusal.body);
  reply.hijack();
  const raw = reply.raw;
  raw.writeHead(200, {
    'content-type': 'text/event-stream; charset=utf-8',
    'cache-control': 'no-cache, no-transform',
    connection: 'keep-alive',
    'x-accel-buffering': 'no',
  });
  raw.write('retry: 5000\n\n');
  const send = (event: LiveEvent) => {
    raw.write(`data: ${JSON.stringify(event)}\n\n`);
  };
  const stop = listen({ tenantId: ctx.tenantId, personId: ctx.personId as string, send });
  const beat = setInterval(() => raw.write(': keep-alive\n\n'), KEEP_ALIVE_MS);
  const close = () => {
    clearInterval(beat);
    stop();
  };
  request.raw.on('close', close);
  raw.on('error', close);
}

export function registerStreamRoutes(app: FastifyInstance, pool: Pool): void {
  app.get(`${P}/stream`, (request, reply) => stream(pool, request, reply));
  app.put(`${P}/delivered`, NO_BODY, async (request, reply) => {
    const ctx = await requireAuth(pool, request, reply);
    if (!ctx) return;
    const refusal = refusalOf(ctx);
    if (refusal) return reply.code(refusal.status).send(refusal.body);
    const reader = readerOf(ctx);
    const outcome = await withTenant(pool, ctx.tenantId, (tx) => delivered(tx, reader));
    if ('refusal' in outcome) return reply.code(outcome.refusal.status).send(outcome.refusal.body);
    reader.outbox.flush();
    return reply.send(outcome.ok);
  });
}
