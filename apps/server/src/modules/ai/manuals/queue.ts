import type { PoolClient } from 'pg';
import type { AiSuggestPayload } from '@uptimo/shared';
import { jobDb, type TicketListener } from '../../../kernel/index.js';
import { machineFamily } from '../../plant/index.js';
import { pdfTicketRow } from '../../tickets/index.js';
import type { AiConfig } from '../config.js';
import { ensureAiQueue } from '../queue.js';
import { documentsForMachine } from '../repo/manuals.js';
import { AI_SUGGEST_QUEUE, gateRealCalls } from '../suggest.js';
import { MANUAL_PROMPT_VERSION } from './features.js';

/** Whether the ticket's machine has a manual that has been read. */
async function hasReadManual(
  client: PoolClient,
  tenantId: string,
  ticketId: string,
): Promise<boolean> {
  const row = (await pdfTicketRow(client, tenantId, ticketId))[0];
  const family = row?.machine_id ? await machineFamily(client, tenantId, row.machine_id) : null;
  if (!family) return false;
  const docs = await documentsForMachine(client, tenantId, {
    machineId: family.machine.id,
    make: family.machine.make ?? null,
    model: family.machine.model ?? null,
  });
  return docs.some((d) => d.status === 'ready');
}

/**
 * A ticket listener (ADR 0165): a raised ticket whose machine has a manual that has been read gets the manual's points
 * for its problem. Runs inside the raise's transaction, so the job exists only if the ticket does. Not queued when
 * nobody could run it (the same gates as the diagnosis); the job re-checks them all.
 */
export function manualHintQueuer(ai: AiConfig): TicketListener {
  return async (client, write) => {
    if (write.command !== 'raise' || !write.boss) return;
    if (ai.production && (ai.apiKey === null || ai.residencyRecord === null)) return;
    if (await gateRealCalls(client, write.tenantId, ai, 'manual_hint')) return;
    if (!(await hasReadManual(client, write.tenantId, write.ticketId))) return;
    await ensureAiQueue(write.boss);
    const payload: AiSuggestPayload = {
      v: 1,
      tenantId: write.tenantId,
      feature: 'manual_hint',
      subjectType: 'ticket',
      subjectId: write.ticketId,
      promptVersion: MANUAL_PROMPT_VERSION,
    };
    await write.boss.send(AI_SUGGEST_QUEUE, payload, { db: jobDb(client) });
  };
}
