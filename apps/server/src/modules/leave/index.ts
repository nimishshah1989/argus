import type { PortTx } from '@uptimo/shared';
import { defineModule } from '../../kernel/index.js';
import { liveLeaveBetween } from './repo.js';
import { registerLeaveRoutes } from './routes.js';

export interface ApprovedLeave {
  personId: string;
  from: string;
  to: string;
  halfDay: boolean;
}

/**
 * The approved leave whose days touch a period (ADR 0431): what the manpower plan, PM dates and Floor Mode ask so a
 * person on leave is not planned, picked or locked in. A waiting request is not leave yet.
 */
export async function approvedLeaveBetween(
  tx: PortTx,
  tenantId: string,
  q: { from: string; to: string; personIds?: readonly string[] },
): Promise<ApprovedLeave[]> {
  const rows = await liveLeaveBetween(tx as Parameters<typeof liveLeaveBetween>[0], tenantId, {
    ...q,
    approvedOnly: true,
  });
  return rows.map((r) => ({ personId: r.personId, from: r.from, to: r.to, halfDay: r.halfDay }));
}

/** Leave requests: ask, the company's approval steps sign, approved leave tells scheduling (ADR 0431). */
export const leaveModule = defineModule({ name: 'leave', register: registerLeaveRoutes });

/** The people among `personIds` on a full day of approved leave on `day`: a job raised that day skips them. */
export async function onLeave(
  tx: PortTx,
  tenantId: string,
  personIds: readonly string[],
  day: string,
): Promise<Set<string>> {
  if (personIds.length === 0) return new Set();
  const rows = await approvedLeaveBetween(tx, tenantId, { from: day, to: day, personIds });
  return new Set(rows.filter((r) => !r.halfDay).map((r) => r.personId));
}
