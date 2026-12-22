import type { PoolClient } from 'pg';
import { allocateRef } from './ticket.js';

/** Whether a reference is a PM's provisional one, which no screen shows (ADR 0276). */
export const isUnnumberedPm = (ref: string): boolean => ref.startsWith('PMD-');

/**
 * Gives a PM job its `PM-` number when its report is filed (ADR 0276), in the caller's transaction; a job that
 * already has a number keeps it. Returns the number it now has.
 */
export async function numberPmJob(
  client: PoolClient,
  tenantId: string,
  ticketId: string,
  ref: string,
): Promise<string> {
  if (!isUnnumberedPm(ref)) return ref;
  const numbered = await allocateRef(client, tenantId, 'pm');
  await client.query(
    'UPDATE ticket SET ref = $3, updated_at = now() WHERE tenant_id = $1 AND id = $2',
    [tenantId, ticketId, numbered],
  );
  return numbered;
}
