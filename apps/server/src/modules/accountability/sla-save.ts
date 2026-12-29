import type { PoolClient } from 'pg';
import type { PgBoss } from 'pg-boss';
import { refuse, type AuthContext, type Refusal } from '../../kernel/index.js';
import { audit } from '../ops/index.js';
import { hasShifts } from '../plant/index.js';
import { lockRefCounter } from '../tickets/index.js';
import {
  currentPolicies,
  loadSlaPolicies,
  upsertPolicy,
  type PolicyInput,
} from './repo/policies.js';
import { reconcileSlaPolicies } from './sla.js';

export { loadSlaPolicies };

/**
 * One severity's SLA time limits saved as the Severity and SLA page saves all four (ADR 0356, the SLA setup file):
 * the same shift check, the same audit line and the same re-timing of open tickets. A severity left out keeps
 * whatever it had, and one never set has no clock.
 */
export async function saveSlaPolicy(
  tx: PoolClient,
  ctx: AuthContext,
  policy: PolicyInput,
  boss?: PgBoss,
): Promise<Refusal> {
  if (policy.businessHoursOnly && !(await hasShifts(tx)))
    return refuse(
      422,
      'validation',
      'Shift hours only needs the shifts first',
      'businessHoursOnly',
    );
  await lockRefCounter(tx, ctx.tenantId, 'BD');
  const before = await currentPolicies(tx);
  await upsertPolicy(tx, ctx.tenantId, policy);
  await audit.record(tx, {
    tenantId: ctx.tenantId,
    loginId: ctx.loginId,
    supportGrantId: ctx.supportGrantId,
    action: 'sla_policy.update',
    entity: 'sla_policy',
    before,
    after: [policy],
  });
  await reconcileSlaPolicies(tx, ctx.tenantId, boss);
  return { status: 200, body: { ok: true } };
}
