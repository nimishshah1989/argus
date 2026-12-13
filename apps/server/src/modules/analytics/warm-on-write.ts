import type { FastifyInstance } from 'fastify';
import type { PgBoss } from 'pg-boss';
import { ensureWarmQueue } from './jobs.js';
import { FIGURES_WARM_QUEUE } from './served.js';

/** The methods that can change a plant's rows; a reply to any other cannot have moved the data stamp. */
const WRITES = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

/** The singleton key of a write's warm job: one queued per plant, however many writes land before it runs. */
export const writeWarmKey = (tenantId: string): string => `${tenantId}:write`;

/**
 * After a signed-in write succeeds, queue one warm of the plant's today (extends ADR 0024; ADR draft pending a plan branch). Until now only a stale read queued
 * it, so the first head to open the figures after a close still saw the old ones and had to read again. The job
 * skips in a few milliseconds when the write touched no table the figures read (`warmServedRun` compares stamps), so
 * no route has to say whether it moved the figures. Runs after the reply is sent and never holds it; a failed enqueue only logs.
 */
export function registerWarmOnWrite(app: FastifyInstance, boss: PgBoss | undefined): void {
  if (!boss) return;
  // Not awaited: an awaited hook would hold back the request's own "request completed" line and its time.
  app.addHook('onResponse', (request, reply, done) => {
    const tenantId = request.auth?.tenantId;
    if (tenantId && WRITES.has(request.method) && reply.statusCode < 400)
      ensureWarmQueue(boss)
        .then(() =>
          boss.send(
            FIGURES_WARM_QUEUE,
            { v: 1, tenantId },
            { singletonKey: writeWarmKey(tenantId) },
          ),
        )
        // the next stale read or the daily warm still catches up
        .catch((error: unknown) =>
          request.log.error({ err: error, tenantId }, 'figures.warm enqueue after a write failed'),
        );
    done();
  });
}
