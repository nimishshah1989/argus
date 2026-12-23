import type { PoolClient } from 'pg';
import { canSetPmTypes } from '@uptimo/domain/pm-lifecycle';
import { pmTypeCreateSchema, pmTypePatchSchema, type PmTypeReply } from '@uptimo/shared/pm-types';
import { exists } from './repo/plant-settings.js';
import { pmTypeStore, syncPmTypePlans } from './repo/pm-types.js';
import type { Problem, Resource } from './settings-resources.js';

/**
 * Settings > PM types (ADR 0278): the company's list of PM types, through the generic settings routes. Every save gives
 * the machines it covers their row, so the calendar plans the type at once.
 */

export const pmTypeReply = (row: Record<string, unknown>): Record<string, unknown> => ({
  id: row.id,
  name: row.name,
  categories: (row.categories as string[] | null) ?? [],
  machineId: row.machine_id ?? null,
  intervalDays: row.interval_days,
  standardMinutes: row.standard_minutes ?? null,
  doneBy: row.done_by,
  askProduction: row.ask_production === true,
  coveredByBigger: row.covered_by_bigger === true,
  checklist: (row.checklist as unknown[] | null) ?? [],
  active: row.active === true,
});

/** A type is for categories or for one machine: with neither it would reach no machine, with both it is unclear. */
async function checkPmType(tx: PoolClient, type: Record<string, unknown>): Promise<Problem | null> {
  const categories = (type.categories as string[] | undefined) ?? [];
  const machineId = (type.machineId as string | null | undefined) ?? null;
  if (machineId !== null && categories.length > 0)
    return { field: 'categories', message: 'A type made for one machine has no categories' };
  if (machineId === null && categories.length === 0)
    return { field: 'categories', message: 'Choose at least one machine category' };
  if (machineId !== null && !(await exists(tx, 'machine', machineId)))
    return { field: 'machineId', message: 'Unknown machine', missing: true };
  return null;
}

/** The company's types a kind of machine takes, by name; the ones made for a single machine are left to its page. */
export async function pmTypesOfKind(tx: PoolClient, category: string): Promise<PmTypeReply[]> {
  const rows = await pmTypeStore.all(tx);
  return rows
    .filter((row) => ((row.categories as string[] | null) ?? []).includes(category))
    .map((row) => pmTypeReply(row) as PmTypeReply);
}

export const pmTypes: Resource = {
  path: 'settings/pm-types',
  table: 'pm_type',
  store: pmTypeStore,
  kind: 'pm_type',
  order: 'name',
  columns: {
    name: 'name',
    categories: 'categories',
    machineId: 'machine_id',
    intervalDays: 'interval_days',
    standardMinutes: 'standard_minutes',
    doneBy: 'done_by',
    askProduction: 'ask_production',
    coveredByBigger: 'covered_by_bigger',
    checklist: 'checklist',
    active: 'active',
  },
  fixed: ['machineId'],
  uniqueField: 'name',
  taken: 'There is already a PM type with that name',
  can: canSetPmTypes,
  create: pmTypeCreateSchema,
  patch: pmTypePatchSchema,
  reply: pmTypeReply,
  switchTo: (active) => ({ active }),
  check: checkPmType,
  afterSave: async (tx, tenantId) => {
    await syncPmTypePlans(tx, tenantId);
  },
};
