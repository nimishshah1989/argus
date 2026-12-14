import type { Pool } from 'pg';
import { withTenant } from '@uptimo/db';
import { reconcileSlaPolicies } from '../modules/accountability/index.js';
import { heldSourceRefs, importBhavin } from '../modules/imports/index.js';
import { addRegisterRows, registerState } from '../modules/plant/seed.js';
import { ticketStatusByRef } from '../modules/tickets/index.js';
import type { SyntheticExport } from './breakdown-log-export.js';
import {
  nothingToAdd,
  phoneTickets,
  planCutover,
  reportLines,
  typedExport,
  type CutoverPlan,
  type Held,
} from './cutover-plan.js';
import type { Grids } from './cutover-sheets.js';
import { ensurePeople, type Tenant } from './legacy-load.js';

/**
 * The cutover load (`pnpm cutover:import`): Bhavin's Excel export into a plant that already exists. It reads what the
 * plant holds, prints the plan, and with `apply` writes only what is missing: machines, today's cells, cell moves,
 * then the typed log rows and the phone tickets, each kind of ticket in an import batch of its own (so either can be
 * taken back with `import:undo`). It deletes and replaces nothing, so a second run adds nothing.
 */
export interface BatchResult {
  batchId: string;
  status: string;
  imported: number;
  skipped: number;
  errored: number;
  pendingPeople: number;
}

export interface CutoverResult {
  plan: CutoverPlan;
  applied: boolean;
  typed: BatchResult | null;
  phone: BatchResult | null;
  /** The plan read again after the writes: every "to add" must be zero. */
  after: CutoverPlan | null;
}

export async function readHeld(pool: Pool, tenantId: string): Promise<Held> {
  return withTenant(pool, tenantId, async (tx) => {
    const { machines, moves } = await registerState(tx, tenantId);
    return {
      machines,
      moves,
      sourceRefs: await heldSourceRefs(tx, tenantId),
      tickets: await ticketStatusByRef(tx, tenantId),
    };
  });
}

async function loadTickets(
  pool: Pool,
  tenant: Tenant,
  exported: SyntheticExport,
): Promise<BatchResult | null> {
  if (exported.tickets.length === 0) return null;
  const pendingPeople = await ensurePeople(pool, tenant.id, JSON.stringify(exported));
  const { batchId, stats } = await importBhavin(pool, tenant.id, exported, {
    timeZone: tenant.timeZone,
    afterImport: (client, tenantId) => reconcileSlaPolicies(client, tenantId),
  });
  const { status, imported, skipped, errored } = stats;
  return { batchId, status, imported, skipped, errored, pendingPeople };
}

export async function runCutover(
  pool: Pool,
  tenant: Tenant,
  grids: Grids,
  options: { apply: boolean },
): Promise<CutoverResult> {
  const held = await readHeld(pool, tenant.id);
  const plan = planCutover(grids, held);
  if (!options.apply) return { plan, applied: false, typed: null, phone: null, after: null };
  await withTenant(pool, tenant.id, (tx) =>
    addRegisterRows(tx, tenant.id, {
      machines: plan.machines.add,
      cells: plan.machines.cells,
      moves: plan.moves.add.map((move) => ({
        code: move.machineId,
        day: move.date as string,
        fromCell: move.fromCell,
        toCell: move.toCell,
        fromLocation: move.fromLocation,
        toLocation: move.toLocation,
      })),
    }),
  );
  const typed = await loadTickets(pool, tenant, typedExport(plan, held));
  // Read again: the typed rows just took their numbers, and a phone ticket must not reuse one.
  const phone = await loadTickets(
    pool,
    tenant,
    phoneTickets(plan, await readHeld(pool, tenant.id)),
  );
  const after = planCutover(grids, await readHeld(pool, tenant.id));
  return { plan, applied: true, typed, phone, after };
}

const batchLine = (label: string, batch: BatchResult | null): string =>
  batch === null
    ? `${label}: nothing to load`
    : `${label}: batch ${batch.batchId} ${batch.status} | imported ${batch.imported} skipped ${batch.skipped} ` +
      `errored ${batch.errored} | placeholder people ${batch.pendingPeople}`;

/** What the command prints. The last line says whether the run is clean. */
export function resultLines(result: CutoverResult): string[] {
  const lines = reportLines(result.plan);
  if (!result.applied || !result.after) {
    return [...lines, 'DRY RUN: nothing was written. Run again with --apply to load.'];
  }
  const failed = [result.typed, result.phone].some((batch) => batch && batch.status !== 'done');
  const clean = nothingToAdd(result.after) && !failed;
  return [
    ...lines,
    batchLine('typed rows', result.typed),
    batchLine('phone tickets', result.phone),
    clean
      ? 'APPLIED: a second run would add nothing.'
      : 'APPLIED WITH GAPS: rows are still missing; read the lines above and the batch report.',
  ];
}

export function succeeded(result: CutoverResult): boolean {
  if (!result.applied) return true;
  const failed = [result.typed, result.phone].some((batch) => batch && batch.status !== 'done');
  return !failed && result.after !== null && nothingToAdd(result.after);
}
