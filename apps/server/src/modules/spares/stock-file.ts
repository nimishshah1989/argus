import type { PoolClient } from 'pg';
import {
  cellText,
  findHeadings,
  mappingProblem,
  readStockRows,
  suggestMapping,
  type FileGrid,
  type StockFileRow,
  type StockMapping,
} from '@uptimo/domain';
import type {
  StockCheckBody,
  StockPreviewReply,
  StockRowState,
  StockUploadReply,
} from '@uptimo/shared';
import { refuse, type AuthContext } from '../../kernel/index.js';
import { finishUploadBatch, insertUploadBatch, pendingUploadBatch } from '../imports/index.js';
import { audit } from '../ops/index.js';
import { setting, upsertSetting } from '../plant/index.js';
import type { Outcome } from './lines.js';
import * as repo from './repo.js';
import { writeStockRows, type StockWrite } from './repo/files.js';

export const STOCK_SOURCE = 'spares:stock';
export const COLUMNS_SETTING = 'spares.stockColumns';
const SAMPLE_ROWS = 5;
const PREVIEW_ROWS = 300;

const fileRefusal = (problem: string, field = 'file') => ({
  refusal: refuse(422, 'validation', problem, field),
});

async function savedMapping(tx: PoolClient, tenantId: string): Promise<StockMapping> {
  const value = await setting(tx, tenantId, COLUMNS_SETTING);
  return value && typeof value === 'object' ? (value as StockMapping) : {};
}

/**
 * Keeps the uploaded file as a batch and says what it found: the headings, the first rows, and last time's columns
 * where this file has them. Nothing is loaded. When last time's columns do not fit, `problem` says so in words.
 */
export async function uploadStockFile(
  tx: PoolClient,
  ctx: AuthContext,
  grid: FileGrid,
  fileName: string | null,
): Promise<Outcome<StockUploadReply>> {
  const file = findHeadings(grid);
  if ('problem' in file) return fileRefusal(file.problem);
  const data = grid
    .slice(file.top + 1)
    .map((cells, i) => ({ row: file.top + 2 + i, cells: cells.map((cell) => cellOf(cell)) }))
    .filter((row) => row.cells.some((cell) => cell !== null));
  if (data.length === 0) return fileRefusal('The file has headings but no rows under them.');
  const headings = (grid[file.top] ?? []).map((cell) => cellText(cell));
  const saved = await savedMapping(tx, ctx.tenantId);
  const batchId = await insertUploadBatch(tx, {
    tenantId: ctx.tenantId,
    source: STOCK_SOURCE,
    stats: JSON.stringify({ fileName, headings, top: file.top }),
    rows: data,
  });
  const hasSaved = Object.keys(saved).length > 0;
  return {
    ok: {
      batchId,
      fileName,
      headers: file.headers,
      sample: data
        .slice(0, SAMPLE_ROWS)
        .map((row) =>
          headings.flatMap((heading, at) =>
            heading === '' ? [] : [cellText(row.cells[at] ?? null)],
          ),
        ),
      rowCount: data.length,
      mapping: suggestMapping(file.headers, saved),
      problem: hasSaved ? mappingProblem(file.headers, saved) : null,
    },
  };
}

/** A cell as the batch keeps it: a number stays a number, everything else is its text, an empty cell is null. */
function cellOf(cell: FileGrid[number][number]): string | number | null {
  if (typeof cell === 'number') return cell;
  const text = cellText(cell);
  return text === '' ? null : text;
}

interface Checked {
  rows: StockFileRow[];
  states: StockRowState[];
  was: (number | null)[];
  writes: StockWrite[];
  notInFile: number;
  /** The newest file date already saved on a spare this file names; null when it names only new ones. */
  latest: Date | null;
  asOf: Date;
}

const REPLACED = refuse(
  409,
  'conflict',
  'This upload was already loaded or replaced. Upload the file again.',
  'id',
);

/** The file as it was read: the headings on their own row, every kept row at its own row number. */
function keptGrid(batch: { stats: Record<string, unknown>; rows: unknown[] }) {
  const stats = batch.stats as { headings: string[]; top: number };
  const grid: FileGrid = [];
  grid[stats.top] = stats.headings;
  for (const row of batch.rows as { row: number; cells: (string | number | null)[] }[])
    grid[row.row - 1] = row.cells;
  for (let i = 0; i < grid.length; i++) grid[i] ??= [];
  return { grid, top: stats.top, headers: stats.headings.filter((heading) => heading !== '') };
}

/** A blank cell in the file keeps what is saved, so it is not a change. A known spare's unit is never a change: it keeps its own. */
const kept = (saved: number | null, file: number | null): boolean =>
  file === null || file === saved;

function stateOf(spare: repo.SpareRow | undefined, row: StockFileRow): StockRowState {
  if (!spare) return 'new';
  const unchanged =
    spare.fileQty === row.stock &&
    spare.name === row.name &&
    kept(spare.minQty, row.minQty) &&
    kept(spare.unitCost, row.unitCost);
  return unchanged ? 'same' : 'changed';
}

/** Each row beside the plant's spare of the same code: what it would do, and what the figure was. */
function compare(rows: readonly StockFileRow[], known: Map<string, repo.SpareRow>) {
  const named = new Set<string>();
  const states: StockRowState[] = [];
  const was: (number | null)[] = [];
  const writes: StockWrite[] = [];
  let latest: Date | null = null;
  for (const row of rows) {
    const spare = known.get(row.code.toLowerCase());
    was.push(spare?.fileQty ?? null);
    // A row left out for a mistake still names its spare: the file does not omit it.
    named.add(row.code.toLowerCase());
    if (spare?.fileAsOf && (latest === null || spare.fileAsOf > latest)) latest = spare.fileAsOf;
    if (row.problem !== null || row.stock === null) {
      states.push('error');
      continue;
    }
    const { code, name, unit, minQty, unitCost, stock } = row;
    writes.push({ id: spare?.id ?? null, code, name, unit, minQty, unitCost, stock });
    states.push(stateOf(spare, row));
  }
  const notInFile = [...known.values()].filter(
    (spare) => spare.active && !spare.pending && !named.has(spare.code.toLowerCase()),
  ).length;
  return { states, was, writes, notInFile, latest };
}

/** Reads the kept rows with the chosen columns and compares each with the plant's spares. Writes nothing. */
async function check(
  tx: PoolClient,
  batchId: string,
  body: StockCheckBody,
): Promise<Outcome<Checked>> {
  const batch = await pendingUploadBatch(tx, batchId, STOCK_SOURCE);
  if (!batch) return { refusal: REPLACED };
  const asOf = body.asOf ? new Date(body.asOf) : new Date();
  if (asOf.getTime() > Date.now() + 60_000)
    return fileRefusal('The date the file was taken from SAP is in the future.', 'asOf');
  const { grid, top, headers } = keptGrid(batch);
  const wrong = mappingProblem(headers, body.mapping);
  if (wrong) return fileRefusal(wrong, 'mapping');
  const rows = readStockRows(grid, { headers, top }, body.mapping);
  if ('problem' in rows) return fileRefusal(rows.problem);
  const compared = compare(rows, await repo.sparesByCode(tx));
  // An older file would move the stock and its date backwards, and count lines the stores already posted twice.
  if (compared.latest && asOf < compared.latest)
    return fileRefusal(
      `Stock was already loaded from a file taken on ${compared.latest.toISOString()}, which is later than this one. Load the newer file, or correct the date and time this file was taken from SAP.`,
      'asOf',
    );
  return { ok: { rows, asOf, ...compared } };
}

function countsOf(states: readonly StockRowState[]): StockPreviewReply['counts'] {
  const counts = { new: 0, changed: 0, same: 0, error: 0 };
  for (const state of states) counts[state] += 1;
  return counts;
}

export async function checkStockFile(
  tx: PoolClient,
  batchId: string,
  body: StockCheckBody,
): Promise<Outcome<StockPreviewReply>> {
  const checked = await check(tx, batchId, body);
  if ('refusal' in checked) return checked;
  const { rows, states, was, notInFile, asOf } = checked.ok;
  const all = rows.map((row, i) => ({
    row: row.row,
    code: row.code,
    name: row.name,
    state: states[i] as StockRowState,
    problem: row.problem,
    stock: row.stock,
    was: was[i] ?? null,
  }));
  // Every row left out is shown; the rows that load fill what is left of the page.
  const errors = all.filter((row) => row.state === 'error');
  const rest = all.filter((row) => row.state !== 'error');
  return {
    ok: {
      batchId,
      asOf: asOf.toISOString(),
      counts: countsOf(states),
      notInFile,
      rows: [...errors, ...rest].slice(0, Math.max(PREVIEW_ROWS, errors.length)),
    },
  };
}

/** A code that is on more than one row, with those rows; undefined when every code is on one row. */
function repeatedCode(rows: readonly StockFileRow[]): { code: string; rows: number[] } | undefined {
  const at = new Map<string, number[]>();
  for (const row of rows) {
    if (row.code === '') continue;
    const key = row.code.toLowerCase();
    at.set(key, [...(at.get(key) ?? []), row.row]);
  }
  for (const row of rows) {
    const found = at.get(row.code.toLowerCase());
    if (found && found.length > 1) return { code: row.code, rows: found };
  }
  return undefined;
}

/** Loads the file: the same check, then the write, the batch closed, the columns remembered, one audit line. */
export async function loadStockFile(
  tx: PoolClient,
  ctx: AuthContext,
  batchId: string,
  body: StockCheckBody,
): Promise<Outcome<{ batchId: string; asOf: string; counts: StockPreviewReply['counts'] }>> {
  // Taken before the file is compared with the spares, so no code or name can appear between the check and the write.
  await repo.lockSpareNames(tx, ctx.tenantId);
  const checked = await check(tx, batchId, body);
  if ('refusal' in checked) return checked;
  const { rows, states, writes, asOf } = checked.ok;
  // ADR 0090: a file with one row per store or per batch of a code is refused whole, never summed or half loaded.
  const twice = repeatedCode(rows);
  if (twice)
    return fileRefusal(
      `The code ${twice.code} is on rows ${twice.rows.join(' and ')}. One spare is one row; add the rows up in the file and upload again. Nothing was loaded.`,
    );
  if (writes.length === 0)
    return fileRefusal('No row of this file can be loaded. Check the file and the columns chosen.');
  await writeStockRows(tx, { tenantId: ctx.tenantId, batchId, asOf, rows: writes });
  const counts = countsOf(states);
  await finishUploadBatch(tx, {
    batchId,
    stats: JSON.stringify({ loaded: counts, asOf: asOf.toISOString(), mapping: body.mapping }),
    rows: rows.map((row, i) => ({
      row: row.row,
      state: states[i] as StockRowState,
      problem: row.problem,
    })),
  });
  await upsertSetting(tx, ctx.tenantId, COLUMNS_SETTING, body.mapping);
  await audit.record(tx, {
    tenantId: ctx.tenantId,
    loginId: ctx.loginId,
    supportGrantId: ctx.supportGrantId,
    action: 'spare.stock.load',
    entity: 'import_batch',
    entityId: batchId,
    before: null,
    after: { ...counts, asOf: asOf.toISOString() },
  });
  return { ok: { batchId, asOf: asOf.toISOString(), counts } };
}
