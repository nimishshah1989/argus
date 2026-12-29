import type { PoolClient } from 'pg';
import { serviceTypeCreateSchema, serviceTypePatchSchema } from '@uptimo/shared';
import {
  ensureServiceTypeDefaults,
  serviceTypeNameTaken,
  serviceTypeStore,
} from './repo/service-types.js';
import type { Problem, Resource } from './settings-resources.js';

/**
 * Settings > Services, the company's types (ADR 0343): AMC and warranty types, legal tests with their form and months,
 * calibrations with their months. Through the generic settings routes, so every change is audited the same way. A type
 * is switched off, never deleted: a line on a machine always names a type that exists.
 */

type Reply = Record<string, unknown>;

export const serviceTypeReply = (row: Record<string, unknown>): Reply => ({
  id: row.id,
  kind: row.kind,
  name: row.name,
  form: row.form ?? null,
  months: row.months === null || row.months === undefined ? null : Number(row.months),
  active: row.active === true,
});

/** Two types of one kind may not share a name (letter case and spaces ignored), as the unique index says. */
async function checkServiceType(
  tx: PoolClient,
  type: Reply,
  edit: unknown,
): Promise<Problem | null> {
  const before = (edit as { before?: Reply } | undefined)?.before;
  const name = type.name as string;
  if (before && before.name === name) return null;
  return (await serviceTypeNameTaken(tx, type.kind as string, name, (before?.id as string) ?? null))
    ? { field: 'name', message: 'There is already a type with that name', conflict: true }
    : null;
}

export const serviceTypes: Resource = {
  path: 'settings/service-types',
  table: 'service_type',
  store: serviceTypeStore,
  kind: 'service_type',
  order: 'kind, name',
  columns: { kind: 'kind', name: 'name', form: 'form', months: 'months', active: 'active' },
  fixed: ['kind'],
  create: serviceTypeCreateSchema,
  patch: serviceTypePatchSchema,
  reply: serviceTypeReply,
  switchTo: (active) => ({ active }),
  check: checkServiceType,
  prepare: ensureServiceTypeDefaults,
};
