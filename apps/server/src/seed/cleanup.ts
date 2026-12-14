import type { Pool } from 'pg';
import { withTenant } from '@uptimo/db';
import {
  codedPlaceholders,
  deactivatePlaceholder,
  type Placeholder,
} from '../modules/identity/index.js';
import {
  failBatch,
  lockBatchRow,
  noImportInFlight,
  stuckBatches,
  type StuckBatch,
} from '../modules/imports/index.js';
import { audit } from '../modules/ops/index.js';

/**
 * Cleans rows that are provably not real, without raw SQL: a dry run first, every change in the audit trail.
 *
 * It deletes nothing. A coded placeholder person ("Person 11") that nothing points at is switched off; an import
 * batch left "running" by a process that died (running for hours, no ticket made, no import in flight) is closed as failed. Anything else it finds
 * is listed and left alone.
 */

export interface CleanupOptions {
  apply: boolean;
  /** Who ran it; written on every audit line. */
  operator: string;
  /** A batch must have been running this long to count as stuck. */
  stuckAfterHours: number;
  now?: Date;
}

export interface CleanupResult {
  applied: boolean;
  people: { off: Placeholder[]; referenced: Placeholder[] };
  /** `importRunning`: an import was in flight, so no batch was judged or closed. */
  batches: { failed: StuckBatch[]; holdTickets: StuckBatch[]; importRunning: boolean };
}

const unreferenced = (person: Placeholder): boolean => Object.keys(person.references).length === 0;

type Tx = Parameters<Parameters<typeof withTenant>[2]>[0];

async function switchOff(
  tx: Tx,
  tenantId: string,
  people: readonly Placeholder[],
  operator: string,
): Promise<void> {
  for (const person of people) {
    if (!(await deactivatePlaceholder(tx, tenantId, person.id))) continue;
    await audit.record(tx, {
      tenantId,
      loginId: null,
      action: 'cleanup.placeholder_off',
      entity: 'person',
      entityId: person.id,
      before: { active: true },
      after: { active: false, operator },
    });
  }
}

async function closeBatches(
  tx: Tx,
  tenantId: string,
  batches: readonly StuckBatch[],
  operator: string,
): Promise<void> {
  for (const batch of batches) {
    const before = await lockBatchRow(tx, tenantId, batch.id);
    const kept = (before?.stats ?? {}) as Record<string, unknown>;
    const stats = JSON.stringify({ ...kept, abandoned: true, operator });
    if ((await failBatch(tx, { stats, batchId: batch.id, tenantId })) !== 1) continue;
    await audit.record(tx, {
      tenantId,
      loginId: null,
      action: 'cleanup.batch_failed',
      entity: 'import_batch',
      entityId: batch.id,
      before: { status: before?.status ?? null, stats: before?.stats ?? null },
      after: { status: 'failed', abandoned: true, operator },
    });
  }
}

export async function runCleanup(
  pool: Pool,
  tenantId: string,
  options: CleanupOptions,
): Promise<CleanupResult> {
  const cutoff = new Date(
    (options.now ?? new Date()).getTime() - options.stuckAfterHours * 3_600_000,
  );
  return withTenant(pool, tenantId, async (tx) => {
    const people = await codedPlaceholders(tx, tenantId);
    const idle = await noImportInFlight(tx, tenantId);
    const batches = idle ? await stuckBatches(tx, tenantId, cutoff) : [];
    const result: CleanupResult = {
      applied: options.apply,
      people: {
        off: people.filter(unreferenced),
        referenced: people.filter((p) => !unreferenced(p)),
      },
      batches: {
        failed: batches.filter((batch) => batch.imported === 0),
        holdTickets: batches.filter((batch) => batch.imported > 0),
        importRunning: !idle,
      },
    };
    if (!options.apply) return result;
    await switchOff(tx, tenantId, result.people.off, options.operator);
    await closeBatches(tx, tenantId, result.batches.failed, options.operator);
    return result;
  });
}

const names = (people: readonly Placeholder[]): string =>
  people.length ? ` (${people.map((p) => p.name).join(', ')})` : '';
const ids = (batches: readonly StuckBatch[]): string =>
  batches.length ? ` (${batches.map((b) => b.id.slice(0, 8)).join(', ')})` : '';

/** What the command prints: coded names and batch ids only. */
export function cleanupLines(result: CleanupResult): string[] {
  const { people, batches } = result;
  const verb = result.applied ? 'switched off' : 'to switch off';
  const closed = result.applied ? 'closed as failed' : 'to close as failed';
  return [
    `coded placeholder people nothing points at: ${people.off.length} ${verb}${names(people.off)}`,
    `coded placeholder people still in use (left alone): ${people.referenced.length}${names(people.referenced)}`,
    `import batches stuck running with no ticket: ${batches.failed.length} ${closed}${ids(batches.failed)}`,
    `import batches stuck running that made tickets (left alone): ${batches.holdTickets.length}${ids(batches.holdTickets)}`,
    ...(batches.importRunning
      ? ['an import is running now: no batch was judged or closed; run again when it has finished']
      : []),
    result.applied
      ? 'APPLIED: every change is in the audit trail.'
      : 'DRY RUN: nothing was written. Run again with --apply.',
  ];
}
