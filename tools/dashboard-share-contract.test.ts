import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { DASHBOARD_SHARE_ROLES, LOGIN_ROLES } from '../packages/shared/src/index.js';

/**
 * The roles a dashboard can be shared with are one list written twice: the CHECK of migration 0055 (ADR 0121) and
 * the shared contract. This reads the migration and fails when they differ.
 */
it('shares a dashboard with exactly the sign-in roles the migration allows', () => {
  const sql = readFileSync('packages/db/migrations/0055_dashboard_shared_with.sql', 'utf8');
  const list = /shared_with <@ ARRAY\[([^\]]*)\]/.exec(sql)?.[1] ?? '';
  const roles = [...list.matchAll(/'([^']+)'/g)].map((m) => m[1]);
  expect(roles).toEqual([...DASHBOARD_SHARE_ROLES]);
  expect(roles).toEqual([...LOGIN_ROLES]);
  expect(sql).toContain(`cardinality(shared_with) <= ${LOGIN_ROLES.length}`);
});
