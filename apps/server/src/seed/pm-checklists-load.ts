import type { Pool } from 'pg';
import { withTenant } from '@uptimo/db';
import {
  machineIdsByCode,
  plannedMachineCodes,
  setMachineChecklists,
} from '../modules/plant/seed.js';
import type { PmToolkit } from './pm-toolkit.js';

export interface PmChecklistsResult {
  apply: boolean;
  /** Each form type and how many of the tool's machines use it. */
  types: { code: string; title: string; points: number; readings: number; machines: number }[];
  updated: number;
  unchanged: number;
  /** Tool machines that are not in the plant's machine list. */
  unknownMachines: string[];
  /** Tool machines with no active PM plan of their own. */
  noPlan: string[];
  /** Machines in the PM plan that no form covers: they need a form from the plant. */
  uncovered: string[];
}

/**
 * Puts the plant's PM form on each machine's PM plan (ADR 0275): the tool's machine list says which form a machine
 * takes. Dry run unless `apply`: the same work runs and is rolled back, so the counts are the real ones.
 */
export async function loadPmChecklists(
  pool: Pool,
  tenantId: string,
  toolkit: PmToolkit,
  options: { apply: boolean },
): Promise<PmChecklistsResult> {
  const forms = new Map(toolkit.types.map((type) => [type.code, type]));
  const result: PmChecklistsResult = {
    apply: options.apply,
    types: toolkit.types.map((type) => ({
      code: type.code,
      title: type.title,
      points: type.items.filter((item) => item.kind === 'tick').length,
      readings: type.items.filter((item) => item.kind === 'reading').length,
      machines: toolkit.machines.filter((m) => m.type === type.code).length,
    })),
    updated: 0,
    unchanged: 0,
    unknownMachines: [],
    noPlan: [],
    uncovered: [],
  };
  const rollback = new Error('dry run');
  try {
    await withTenant(pool, tenantId, async (client) => {
      const ids = await machineIdsByCode(
        client,
        toolkit.machines.map((m) => m.code),
      );
      const lists = new Map<string, { code: string; items: readonly unknown[] }>();
      for (const machine of toolkit.machines) {
        const id = ids.get(machine.code.toUpperCase());
        const form = forms.get(machine.type);
        if (!id) result.unknownMachines.push(machine.code);
        else if (form) lists.set(id, { code: machine.code, items: form.items });
      }
      const counts = await setMachineChecklists(client, tenantId, lists);
      Object.assign(result, {
        updated: counts.updated,
        unchanged: counts.unchanged,
        noPlan: counts.noPlan,
      });
      const covered = new Set(toolkit.machines.map((m) => m.code.toUpperCase()));
      result.uncovered = (await plannedMachineCodes(client, tenantId)).filter(
        (c) => !covered.has(c.toUpperCase()),
      );
      if (!options.apply) throw rollback;
    });
  } catch (error) {
    if (error !== rollback) throw error;
  }
  return result;
}

/** The report a person reads: machine codes and counts only. */
export function pmChecklistsLines(result: PmChecklistsResult): string[] {
  const list = (items: string[]) => (items.length > 0 ? items.join(', ') : 'none');
  return [
    ...result.types.map(
      (t) =>
        `form ${t.code} (${t.title}): ${t.points} points, ${t.readings} readings, ${t.machines} machines`,
    ),
    `plans given their form: ${result.updated}, already held it: ${result.unchanged}`,
    `machines not in the plant's list (${result.unknownMachines.length}): ${list(result.unknownMachines)}`,
    `machines with no PM plan of their own (${result.noPlan.length}): ${list(result.noPlan)}`,
    `PM plan machines with no form (${result.uncovered.length}): ${list(result.uncovered)}`,
    result.apply ? 'APPLIED.' : 'DRY RUN: nothing written. Add --apply to write.',
  ];
}
