import type { Pool, PoolClient } from 'pg';
import {
  SETUP_LISTS,
  onSheet,
  SETUP_TEMPLATES,
  type SetupRow,
  type SetupSheet,
  type SetupSheetRow,
  type SetupSheetSave,
  type SetupTemplateStep,
} from '@uptimo/shared';
import { withTenant, type AuthContext } from '../../../../kernel/index.js';
import { audit } from '../../../ops/index.js';
import {
  dropSetupSheetRow,
  keepSetupSheetRow,
  setupSheetBatch,
  setupSheetRows,
  type KeptSheetRow,
} from '../../repo.js';
import { readTable, type TableRow } from '../file.js';
import { runRows } from '../run.js';
import { STEP_RUNNERS } from '../steps.js';
import { plantLists } from '../template-file.js';

const STATE: Record<KeptSheetRow['status'], SetupSheetRow['state']> = {
  pending: 'draft',
  imported: 'saved',
  error: 'problem',
};

const SAVED = 'Saved';
const PERSON_SAVED = 'Saved. Change it on the People page.';
const fold = (text: string) => text.trim().toLowerCase();

/** What a kept row says: the loader's reason, the cells still to fill, or that it is saved. */
function shown(step: SetupTemplateStep, kept: KeptSheetRow): SetupSheetRow {
  return {
    row: kept.row,
    cells: kept.cells,
    state: STATE[kept.status],
    message: kept.error
      ? onSheet(kept.error)
      : kept.status === 'imported'
        ? SAVED
        : stillToFill(step, kept.cells),
  };
}

/** The must-fill cells a draft still lacks, in words: "Fill Machine code to save". */
function stillToFill(step: SetupTemplateStep, cells: readonly string[]): string {
  const missing = SETUP_TEMPLATES[step].flatMap((column, i) =>
    column.required && !cells[i]?.trim() ? [column.header] : [],
  );
  return missing.length ? `Fill ${missing.join(', ')} to save` : 'Not saved yet';
}

/** For each column that names another list, the codes that list has in Uptimo (saved there from its tab or anywhere). */
async function choices(tx: PoolClient, step: SetupTemplateStep): Promise<Record<string, string[]>> {
  const sources = Object.entries(SETUP_LISTS[step] ?? {});
  if (!sources.length) return {};
  const { lists } = await plantLists(tx);
  return Object.fromEntries(sources.map(([key, source]) => [key, [...lists[source]]]));
}

export async function setupSheet(
  pool: Pool,
  ctx: AuthContext,
  step: SetupTemplateStep,
): Promise<SetupSheet> {
  return withTenant(pool, ctx.tenantId, async (tx) => ({
    step,
    rows: (await setupSheetRows(tx, ctx.tenantId, step)).map((kept) => shown(step, kept)),
    inUptimo: await STEP_RUNNERS[step].count(tx),
    choices: await choices(tx, step),
  }));
}

/** The row read as one row of its list's template, numbered as the sheet numbers it. */
function tableRow(
  step: SetupTemplateStep,
  row: number,
  cells: readonly string[],
): TableRow | string {
  const headers = SETUP_TEMPLATES[step].map((column) => column.header);
  const table = readTable(step, [headers, headers.map((_, i) => cells[i] ?? '')]);
  if ('problem' in table) return table.problem;
  return { ...table.rows[0]!, row };
}

/**
 * A code typed twice on the sheet would save the second over the first. The list's first column names its rows on the
 * lists keyed by a code (segments, machines, shifts…); there the second row is refused and names the first.
 */
function twice(
  step: SetupTemplateStep,
  row: number,
  cells: readonly string[],
  others: readonly { row: number; cells: readonly string[] }[],
): string | null {
  const first = SETUP_TEMPLATES[step][0]!;
  if (!/code$/i.test(first.key) || !cells[0]?.trim()) return null;
  const same = others.find((o) => o.row !== row && fold(o.cells[0] ?? '') === fold(cells[0]!));
  return same ? `${first.header} "${cells[0]!.trim()}" is already on row ${same.row}` : null;
}

const message = (done: SetupRow): string =>
  done.state === 'error'
    ? (done.problem ?? 'Not saved')
    : done.state === 'change' && done.changed.length
      ? `Saved: ${done.changed.join(', ')} changed`
      : SAVED;

interface Saving {
  tx: PoolClient;
  ctx: AuthContext;
  step: SetupTemplateStep;
  /** Every row of the tab as it stands, to find a code typed twice. */
  sheet: readonly { row: number; cells: readonly string[] }[];
}

async function saveOne(
  { tx, ctx, step, sheet }: Saving,
  input: { row: number; cells: string[] },
): Promise<KeptSheetRow> {
  const cells = SETUP_TEMPLATES[step].map((_, i) => (input.cells[i] ?? '').trim());
  const base = { row: input.row, cells, error: null };
  const required = SETUP_TEMPLATES[step].some((column, i) => column.required && !cells[i]);
  if (required) return { ...base, status: 'pending' };
  const refused = twice(step, input.row, cells, sheet) ?? null;
  const read = refused ?? tableRow(step, input.row, cells);
  if (typeof read === 'string') return { ...base, status: 'error', error: read };
  const [done] = await runRows(tx, ctx, step, [read]);
  if (done!.state === 'error') return { ...base, status: 'error', error: message(done!) };
  // A saved person lives on the People page; the sheet keeps no copy of their name and number.
  if (step === 'people') return { ...base, cells: [], status: 'imported', error: PERSON_SAVED };
  return { ...base, status: 'imported', error: message(done!) === SAVED ? null : message(done!) };
}

/**
 * Saves the rows as they stand (ADR 0362). A row with every must-fill cell goes through its list's own loader, exactly
 * as a file's row would, and is saved or says why not; a row with a must-fill cell empty stays a draft; a row with no
 * cell left is taken off the sheet (what it saved stays in Uptimo). One audit line a save.
 */
export async function saveSetupSheet(
  pool: Pool,
  ctx: AuthContext,
  step: SetupTemplateStep,
  save: SetupSheetSave,
): Promise<SetupSheetRow[]> {
  return withTenant(pool, ctx.tenantId, async (tx) => {
    const batchId = await setupSheetBatch(tx, ctx.tenantId, step);
    const byRow = new Map((await setupSheetRows(tx, ctx.tenantId, step)).map((r) => [r.row, r]));
    for (const input of save.rows)
      byRow.set(input.row, { ...input, status: 'pending', error: null });
    const sheet = [...byRow.values()];
    const out: SetupSheetRow[] = [];
    const counts = { saved: 0, draft: 0, problem: 0, removed: 0 };
    for (const input of save.rows) {
      if (input.cells.every((cell) => !cell.trim())) {
        await dropSetupSheetRow(tx, batchId, input.row);
        counts.removed += 1;
        continue;
      }
      const kept = await saveOne({ tx, ctx, step, sheet }, input);
      await keepSetupSheetRow(tx, { tenantId: ctx.tenantId, batchId, ...kept });
      const row = shown(step, kept);
      counts[row.state] += 1;
      out.push(row);
    }
    await audit.record(tx, {
      tenantId: ctx.tenantId,
      loginId: ctx.loginId,
      supportGrantId: ctx.supportGrantId,
      action: 'setup.sheet',
      entity: 'import_batch',
      entityId: batchId,
      before: null,
      after: { step, ...counts },
    });
    return out;
  });
}
