import type { Pool, PoolClient } from 'pg';
import {
  SETUP_TARGETS_SETTING,
  type SetupRow,
  type SetupWorkbookResult,
  type SetupWorkbookTab,
} from '@uptimo/shared';
import { withTenant, type AuthContext } from '../../../../kernel/index.js';
import { audit } from '../../../ops/index.js';
import { upsertSetting } from '../../../plant/index.js';
import { finishSetupBatch, insertSetupBatch } from '../../repo.js';
import { countStates, runRows } from '../run.js';
import type { Workbook } from './read.js';

const NONE = { new: 0, change: 0, same: 0, error: 0 };
const PEOPLE_REASON = 'Left out. The reason was shown when the file was checked.';

/** The loaded tab kept as an applied upload, so the list's history and "last loaded" read as for a single file. */
async function keep(
  tx: PoolClient,
  ctx: AuthContext,
  tab: SetupWorkbookTab,
  fileName: string | null,
): Promise<void> {
  const batchId = await insertSetupBatch(tx, {
    tenantId: ctx.tenantId,
    step: tab.step,
    stats: JSON.stringify({ fileName, workbook: true, preview: tab.counts }),
    rows: tab.rows.map(({ row, state }) => ({ row, state })),
  });
  await finishSetupBatch(tx, {
    batchId,
    stats: JSON.stringify({ applied: tab.counts }),
    // A reason on a people row names the person, so the kept row says only that it was left out.
    rows: tab.rows.map(({ row, state, problem }) => ({
      row,
      state,
      problem: problem && tab.step === 'people' ? PEOPLE_REASON : problem,
    })),
  });
  await audit.record(tx, {
    tenantId: ctx.tenantId,
    loginId: ctx.loginId,
    supportGrantId: ctx.supportGrantId,
    action: 'setup.load',
    entity: 'import_batch',
    entityId: batchId,
    before: null,
    after: { step: tab.step, workbook: true, ...tab.counts },
  });
}

async function run(
  tx: PoolClient,
  ctx: AuthContext,
  book: Workbook,
  load: { apply: boolean; fileName: string | null },
): Promise<SetupWorkbookTab[]> {
  if (book.targets) await upsertSetting(tx, ctx.tenantId, SETUP_TARGETS_SETTING, book.targets);
  const tabs: SetupWorkbookTab[] = [];
  // In list order, in one transaction: a machine finds the segment loaded two tabs earlier.
  for (const tab of book.tabs) {
    if (tab.problem !== null) {
      tabs.push({ step: tab.step, tab: tab.tab, problem: tab.problem, counts: NONE, rows: [] });
      continue;
    }
    const rows: SetupRow[] = await runRows(tx, ctx, tab.step, tab.table.rows);
    const done = { step: tab.step, tab: tab.tab, problem: null, counts: countStates(rows), rows };
    if (load.apply) await keep(tx, ctx, done, load.fileName);
    tabs.push(done);
  }
  return tabs;
}

class CheckOnly extends Error {
  constructor(readonly tabs: SetupWorkbookTab[]) {
    super('workbook check');
  }
}

/**
 * Loads every tab of the workbook through each list's own loader, in order, in one transaction. A check runs the very
 * same load and rolls it back, so what a check says is what a load does. A row that cannot be saved is skipped and
 * says why; the rows around it are saved.
 */
export async function loadWorkbook(
  pool: Pool,
  ctx: AuthContext,
  book: Workbook,
  load: { apply: boolean; fileName: string | null },
): Promise<SetupWorkbookResult> {
  const result = (tabs: SetupWorkbookTab[]): SetupWorkbookResult => ({
    loaded: load.apply,
    fileName: load.fileName,
    targets: book.targets,
    tabs,
  });
  if (load.apply)
    return result(await withTenant(pool, ctx.tenantId, (tx) => run(tx, ctx, book, load)));
  try {
    await withTenant(pool, ctx.tenantId, async (tx) => {
      throw new CheckOnly(await run(tx, ctx, book, load));
    });
  } catch (error) {
    if (error instanceof CheckOnly) return result(error.tabs);
    throw error;
  }
  throw new Error('workbook check ended without a result');
}
