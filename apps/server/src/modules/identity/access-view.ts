import type { Pool } from 'pg';
import { canManageAccess, type ActorContext } from '@uptimo/domain';
import { refuse, type AuthContext, type Refusal } from '../../kernel/index.js';
import { findRole, unknownRole } from './access.js';

const isRead = (method: string): boolean => method === 'GET' || method === 'HEAD';

/**
 * The same sign-in, answered as another role would be (ADR 0130): its built-in base and its capabilities, so every
 * check downstream judges the role being looked at. Only for someone who may edit the access map, and only for
 * reads: nothing can be changed while looking. The answers are the looked-at role's, which may show what the looker's
 * own role does not hold; only someone trusted with the whole access map may look.
 */
export async function viewAs(
  pool: Pool,
  auth: AuthContext,
  view: { role: string; method: string },
): Promise<AuthContext | Refusal> {
  const { loginId, personId, shared, grants } = auth;
  const role = auth.role as ActorContext['role'];
  if (auth.supportGrantId || !canManageAccess({ role, loginId, personId, shared, grants }))
    return refuse(403, 'forbidden', 'You do not have permission for this action');
  if (!isRead(view.method))
    return refuse(
      403,
      'view_only',
      'You are viewing as another role. Leave the view to make changes',
    );
  const target = await findRole(pool, auth.tenantId, view.role);
  if (!target) return unknownRole();
  return {
    ...auth,
    role: target.base,
    grants: target.capabilities,
    accessRole: target.id && target.name ? { id: target.id, name: target.name } : null,
    viewingAs: target.name ?? target.key,
  };
}
