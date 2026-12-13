import type { FastifyInstance } from 'fastify';
import type { Pool } from 'pg';
import { canSeeDiagnosis } from '@uptimo/domain';
import { apiError, diagnosisOutputV1Schema, type DiagnosisReply } from '@uptimo/shared';
import { withTenant } from '../../kernel/index.js';
import { requireAuth } from '../identity/index.js';
import { actorOf, forbidden } from '../plant/index.js';
import { refsByIds } from '../tickets/index.js';
import { latestDiagnosis, type StoredDiagnosis } from './repo.js';

/**
 * A job that has not touched its row for this long is dead: the longest wait between tries is 10 minutes plus the
 * 90 s claim lease. Its row stays `running` or `retry_wait`, so without this the card would ask for ever.
 */
const STALE_MS = 15 * 60_000;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Every ticket id a stored diagnosis cites, so one `refsByIds` call re-checks them all under the tenant. */
export function citedTicketIds(stored: StoredDiagnosis | null): string[] {
  const parsed = diagnosisOutputV1Schema.safeParse(stored?.output);
  if (!parsed.success) return [];
  return [...new Set(parsed.data.candidates.flatMap((c) => c.evidenceTicketIds))];
}

/**
 * The reply for one stored row (slice 72c, read path steps 5 to 8). In production only a `live` row is shown; nothing
 * sets `live` yet, so production stays shadow. A job silent past `STALE_MS` reads as failed. A cited ticket the reader can no longer see is left out.
 */
export function diagnosisReply(
  stored: StoredDiagnosis | null,
  production: boolean,
  refs: ReadonlyMap<string, string>,
  now: Date,
): DiagnosisReply {
  if (!stored || (production && stored.mode !== 'live')) return { state: 'none', diagnosis: null };
  if (stored.status === 'running' || stored.status === 'retry_wait')
    return now.getTime() - stored.updatedAt.getTime() > STALE_MS
      ? { state: 'failed', diagnosis: null }
      : { state: 'pending', diagnosis: null };
  const parsed = diagnosisOutputV1Schema.safeParse(stored.output);
  if (stored.status === 'failed' || !parsed.success) return { state: 'failed', diagnosis: null };
  const out = parsed.data;
  return {
    state: 'ready',
    diagnosis: {
      createdAt: stored.createdAt.toISOString(),
      sample: stored.modelRef === 'fake',
      safetyFlagged: out.safetyFlagged,
      safetyReason: out.safetyReason,
      safetyWords: out.safetyWords,
      coverage: out.coverage,
      candidates: out.candidates.map((c) => ({
        cause: c.cause,
        firstCheck: c.firstCheck,
        expectedFix: c.expectedFix,
        isGuess: c.isGuess,
        evidence: c.evidenceTicketIds
          .filter((id) => refs.has(id))
          .map((id) => ({ ticketId: id, ref: refs.get(id)! })),
      })),
    },
  };
}

/**
 * `GET /api/v1/tickets/:id/diagnosis`: the stored AI diagnosis of one breakdown, read-only (slice 72c). Supervisors,
 * heads, the plant head and admin (`canSeeDiagnosis`); a ticket that is missing or another plant's is 404. Model text
 * keeps its placeholders ([P1], [PLANT], [PHONE]); the screen shows them as words, never as names.
 */
export function registerAiRoutes(app: FastifyInstance, pool: Pool, production: boolean): void {
  app.get<{ Params: { id: string } }>('/api/v1/tickets/:id/diagnosis', async (request, reply) => {
    const ctx = await requireAuth(pool, request, reply);
    if (!ctx) return;
    if (!canSeeDiagnosis(actorOf(ctx))) return forbidden(reply);
    const { id } = request.params;
    const unknown = () => reply.code(404).send(apiError('not_found', 'Unknown ticket', 'id'));
    if (!UUID.test(id)) return unknown();
    const result = await withTenant(pool, ctx.tenantId, async (tx) => {
      if ((await refsByIds(tx, ctx.tenantId, [id])).size === 0) return null;
      const stored = await latestDiagnosis(tx, ctx.tenantId, id);
      const refs = await refsByIds(tx, ctx.tenantId, citedTicketIds(stored));
      return diagnosisReply(stored, production, refs, new Date());
    });
    if (!result) return unknown();
    return reply.send(result);
  });
}
