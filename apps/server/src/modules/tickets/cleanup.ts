import type { Pool } from 'pg';
import { withTenant } from '@uptimo/db';
import type { ActorAuth } from './mapper.js';
import * as idem from './repo/idempotency.js';
import { ticketByRef } from './repo/pm.js';
import { executeCommand } from './routes.js';

export type PmJobCleanupLine = {
  ref: string;
  /** What happened: cancelled (or would be, on a dry run), or why it was left alone. */
  result: 'cancelled' | 'not_found' | 'not_pm' | 'started' | 'refused';
  detail?: string;
};

/**
 * Cancels PM jobs the old nightly job raised (ADR 0096), one by one, through the same command an admin's Cancel on the
 * Desk runs, so each keeps its history and gets the reason and the audit line. A job that is not a PM job, or whose
 * work has started (anything but `open`), is left alone and reported. Dry run unless `apply`: every cancel runs and
 * the whole run is rolled back.
 */
export async function cancelOldPmJobs(
  pool: Pool,
  tenantId: string,
  actor: ActorAuth,
  input: { refs: readonly string[]; reason: string; apply: boolean },
): Promise<PmJobCleanupLine[]> {
  const lines: PmJobCleanupLine[] = [];
  const rollback = new Error('dry run');
  try {
    await withTenant(pool, tenantId, async (client) => {
      for (const ref of input.refs) {
        const row = await ticketByRef(client, tenantId, ref);
        if (!row) lines.push({ ref, result: 'not_found' });
        else if (row.raised_channel !== 'pm') lines.push({ ref, result: 'not_pm' });
        else if (row.status !== 'open') lines.push({ ref, result: 'started', detail: row.status });
        else {
          const key = `pm-cleanup-${ref}`;
          const body = { personId: actor.personId, reason: input.reason };
          const binding = idem.computeBinding(tenantId, actor.loginId, key, [
            'cancel',
            body,
            idem.phoneActor(actor),
          ]);
          const outcome = await executeCommand(
            client,
            {
              tenantId,
              ticketId: row.id,
              key,
              action: 'cancel',
              body,
              auth: actor,
              actingPersonId: null,
            },
            binding,
          );
          const message = (outcome.body as { error?: { message?: string } }).error?.message;
          lines.push(
            outcome.status === 200
              ? { ref, result: 'cancelled' }
              : { ref, result: 'refused', detail: message ?? String(outcome.status) },
          );
        }
      }
      if (!input.apply) throw rollback;
    });
  } catch (error) {
    if (error !== rollback) throw error;
  }
  return lines;
}
