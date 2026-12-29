import type { Pool } from 'pg';
import type { SetupPreview, SetupRow, SetupTemplateStep } from '@uptimo/shared';
import { withTenant, type AuthContext } from '../../../kernel/index.js';
import { insertSetupBatch } from '../repo.js';
import type { Table, TableRow } from './file.js';
import { countStates, runRows } from './run.js';
import { takeHandout } from './steps-logins.js';

class Preview extends Error {
  constructor(readonly rows: SetupRow[]) {
    super('setup preview');
  }
}

/** Runs the rows for real, reads what happened, and rolls all of it back: the preview is the apply, undone. */
async function dryRun(
  pool: Pool,
  ctx: AuthContext,
  step: SetupTemplateStep,
  rows: readonly TableRow[],
): Promise<SetupRow[]> {
  try {
    await withTenant(pool, ctx.tenantId, async (tx) => {
      const done = await runRows(tx, ctx, step, rows);
      takeHandout(tx); // the first passwords of a dry run are rolled back with it
      throw new Preview(done);
    });
  } catch (error) {
    if (error instanceof Preview) return error.rows;
    throw error;
  }
  throw new Error('setup preview ended without a result');
}

/**
 * Checks a table of rows against the plant and keeps it as an unloaded upload. A spreadsheet and a document that was
 * read both end here, so both are loaded by the same Load and by the same rules.
 */
export async function storePreview(
  pool: Pool,
  ctx: AuthContext,
  file: { step: SetupTemplateStep; table: Table; fileName: string | null },
): Promise<SetupPreview> {
  const { step, table, fileName } = file;
  const rows = await dryRun(pool, ctx, step, table.rows);
  const counts = countStates(rows);
  const stored = rows.map((row, i) => ({ ...row, values: table.rows[i]!.values }));
  const batchId = await withTenant(pool, ctx.tenantId, (tx) =>
    insertSetupBatch(tx, {
      tenantId: ctx.tenantId,
      step,
      stats: JSON.stringify({ fileName, headers: table.headers, preview: counts }),
      rows: stored,
    }),
  );
  return { batchId, step, fileName, headers: table.headers, counts, rows };
}
