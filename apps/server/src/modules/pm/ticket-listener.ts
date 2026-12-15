import type { PoolClient } from 'pg';
import type { TicketWrite } from '../../kernel/index.js';
import { plantToday } from '../plant/index.js';
import { pmTicketFacts, type PmTicketFacts } from '../tickets/index.js';
import { isRefusal, movePm, pmEnv, SYSTEM, type PmEnv } from './core.js';
import { occurrenceOfTicket, type OccurrenceRow } from './repo/occurrences.js';

/** The ticket commands after which a PM job may have closed or been cancelled. */
const ENDING: ReadonlySet<string> = new Set(['close', 'cancel']);

/**
 * Brings a locked date in line with its job (ADR 0095): a closed job makes the date done on the plant day of the
 * close; a cancelled job gives the date back (still locked, no job). Anything else is left alone. The plan's own
 * `last_done_on` is moved by the ticket's close, not here.
 */
export async function settleWithTicket(
  client: PoolClient,
  env: PmEnv,
  occ: OccurrenceRow,
  ticket: PmTicketFacts | undefined,
): Promise<'done' | 'released' | null> {
  if (occ.state !== 'locked' || !occ.ticketId || !ticket) return null;
  if (ticket.status === 'closed') {
    const doneOn = await plantToday(client, env.tenantId, ticket.closedAt ?? env.now);
    const moved = await movePm(env, occ, 'done', { toleranceDays: 0, doneOn });
    return isRefusal(moved) ? null : 'done';
  }
  if (ticket.status === 'cancelled') {
    const moved = await movePm(env, occ, 'release', { toleranceDays: 0 });
    return isRefusal(moved) ? null : 'released';
  }
  return null;
}

/**
 * The tickets module's write listener (kernel `contributeTicketListener`): runs inside the transaction of a close or
 * a cancel, so the job and its date change together. The audit entry names the login that closed the job. The kernel
 * isolates a listener's failure from the ticket write; the daily run settles any date such a failure left behind.
 */
export async function settleOnTicketWrite(client: PoolClient, write: TicketWrite): Promise<void> {
  if (!ENDING.has(write.command)) return;
  const occ = await occurrenceOfTicket(client, write.tenantId, write.ticketId);
  if (!occ) return;
  const ticket = (await pmTicketFacts(client, write.tenantId, [write.ticketId])).get(
    write.ticketId,
  );
  const env = await pmEnv(client, {
    tenantId: write.tenantId,
    now: write.now,
    boss: write.boss ?? null,
    actor: write.actor ? { loginId: write.actor.loginId, personId: write.actor.personId } : SYSTEM,
  });
  await settleWithTicket(client, env, occ, ticket);
}
