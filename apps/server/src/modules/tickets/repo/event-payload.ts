import type { LoadedCtx, Tx } from '../mapper.js';

/** The spare and the day back an update or a pause named (D1/D2, ADR 0297). */
function spareAndDay(body: Record<string, unknown>): Record<string, unknown> {
  const spare = typeof body.spare === 'string' && body.spare.trim() ? body.spare.trim() : null;
  const day = (body.expectedOn ?? body.expectedBackOn) as string | undefined;
  return { ...(spare ? { spare } : {}), ...(day ? { expectedOn: day } : {}) };
}

/** What an event keeps beyond its type: where a cancelled ticket was (to restore it), the steps a lockout covered,
 * who a transfer or an assign named, and the spare and day back an update or a pause named. */
export function payloadFor(tx: Tx, loaded: LoadedCtx): (() => Record<string, unknown>) | undefined {
  if (tx.action === 'cancel') return () => ({ previousStatus: loaded.ticket.status });
  if (tx.action === 'lockout-confirm') return () => ({ stepCodes: tx.body.stepCodes });
  if (tx.action === 'assign') return () => ({ toPersonId: tx.body.toPersonId });
  // Who a transfer named, so the history says who it went to (Bhaven's demo note D4).
  if (tx.action === 'transfer' && tx.body.toPersonId)
    return () => ({ toPersonId: tx.body.toPersonId });
  // The spare and the day back an update or a pause named, so the history can say them (D1/D2, ADR 0297).
  if (tx.action === 'update' || tx.action === 'pause') return () => spareAndDay(tx.body);
  return undefined;
}
