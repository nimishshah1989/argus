/**
 * Reading a stock file (ADR 0090, points 1 and 2). The file is the plant's own export, so its headings are the
 * plant's: `mapping` says which heading holds which fact. Pure: it takes the cells a reader returned.
 */
export type FileCell = string | number | boolean | Date | null;
export type FileGrid = FileCell[][];

export const STOCK_FIELDS = ['code', 'name', 'stock', 'unit', 'minQty', 'unitCost'] as const;
export type StockField = (typeof STOCK_FIELDS)[number];
export const STOCK_REQUIRED: readonly StockField[] = ['code', 'name', 'stock'];
export type StockMapping = Partial<Record<StockField, string>>;

/** The words a person reads for each fact, in a refusal. */
export const STOCK_FIELD_NAMES: Record<StockField, string> = {
  code: 'spare code',
  name: 'spare name',
  stock: 'stock quantity',
  unit: 'unit',
  minQty: 'minimum stock',
  unitCost: 'price',
};

export const STOCK_MAX_ROWS = 20_000;

export interface StockFileRow {
  /** The row of the sheet, counted as a spreadsheet shows it. */
  row: number;
  code: string;
  name: string;
  stock: number | null;
  unit: string | null;
  minQty: number | null;
  unitCost: number | null;
  /** Why the row cannot be loaded, or null. */
  problem: string | null;
}

export interface StockFile {
  headers: string[];
  /** Where the heading row sits in the grid. */
  top: number;
}

export interface FileProblem {
  problem: string;
}

const isEmpty = (cell: FileCell | undefined): boolean =>
  cell === null || cell === undefined || (typeof cell === 'string' && cell.trim() === '');

export const cellText = (cell: FileCell | undefined): string =>
  isEmpty(cell)
    ? ''
    : cell instanceof Date
      ? cell.toISOString().slice(0, 10)
      : String(cell).trim().replace(/\s+/g, ' ');

/** Headings are compared without case, spaces or punctuation: "Mat. Code" is "mat code" is "MatCode". */
export const headingKey = (heading: string): string =>
  heading.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '');

/**
 * The first row with at least two filled cells is the heading row: SAP list exports often start with a title line or
 * a blank one, and a title sits in one cell.
 */
export function findHeadings(grid: FileGrid): StockFile | FileProblem {
  const top = grid.findIndex((row) => row.filter((cell) => !isEmpty(cell)).length >= 2);
  if (top < 0)
    return { problem: 'The file has no row of headings. It needs a heading above each column.' };
  const headers = (grid[top] ?? []).map(cellText);
  const seen = new Set<string>();
  for (const header of headers) {
    if (header === '') continue;
    const key = headingKey(header);
    if (seen.has(key))
      return {
        problem: `The heading "${header}" appears twice. Rename one of the two columns and upload again.`,
      };
    seen.add(key);
  }
  return { headers: headers.filter((header) => header !== ''), top };
}

/**
 * The mapping to offer: the one saved last time where its headings are in this file, else a heading that is exactly
 * the Argus word. Nothing else is guessed (ADR 0090, point 1).
 */
export function suggestMapping(headers: readonly string[], saved: StockMapping): StockMapping {
  const byKey = new Map(headers.map((header) => [headingKey(header), header]));
  const own: Record<StockField, string[]> = {
    code: ['code', 'sparecode'],
    name: ['name', 'sparename'],
    stock: ['stock', 'stockquantity'],
    unit: ['unit'],
    minQty: ['minimumstock', 'minimum'],
    unitCost: ['price'],
  };
  const out: StockMapping = {};
  for (const field of STOCK_FIELDS) {
    const kept = saved[field] ? byKey.get(headingKey(saved[field])) : undefined;
    const exact = own[field].map((key) => byKey.get(key)).find(Boolean);
    const hit = kept ?? exact;
    if (hit) out[field] = hit;
  }
  return out;
}

/** A chosen heading the file does not have, said so a person can act on it; null when the mapping fits. */
export function mappingProblem(headers: readonly string[], mapping: StockMapping): string | null {
  const keys = new Set(headers.map(headingKey));
  const has = `This file has: ${headers.join(', ')}.`;
  for (const field of STOCK_FIELDS) {
    const heading = mapping[field];
    if (!heading) {
      if (STOCK_REQUIRED.includes(field))
        return `Choose the column that holds the ${STOCK_FIELD_NAMES[field]}. ${has}`;
      continue;
    }
    if (!keys.has(headingKey(heading)))
      return `This file has no column "${heading}", which was chosen for the ${STOCK_FIELD_NAMES[field]}. ${has} Choose the right column, or upload the right file.`;
  }
  const used = STOCK_FIELDS.flatMap((field) =>
    mapping[field] ? [headingKey(mapping[field])] : [],
  );
  if (new Set(used).size !== used.length)
    return 'One column is chosen for two things. Choose a different column for each.';
  return null;
}

/** Digits with a decimal point, plain or grouped by commas the western ("1,234,567") or the Indian ("12,34,567") way. */
const FILE_NUMBER = /^-?(?:\d+|\d{1,3}(?:,\d{3})+|\d{1,2}(?:,\d{2})*,\d{3})(?:\.\d+)?$/;

/**
 * A quantity or a price as a file writes it: 12, 12.5, "1,234.50", "1,23,456". Null when it is not a number. A comma
 * is only ever a thousands mark: "12,5" is refused, never read as 125, because a wrong stock figure is worse than a
 * row left out.
 */
export function fileNumber(cell: FileCell | undefined): number | null {
  if (typeof cell === 'number') return Number.isFinite(cell) ? cell : null;
  const text = cellText(cell);
  const value = FILE_NUMBER.test(text) ? Number(text.replace(/,/g, '')) : Number.NaN;
  return Number.isFinite(value) ? value : null;
}

type Columns = Record<StockField, number | undefined>;
type Flag = { problem: string | null };

function numberOr(
  cells: FileCell[],
  at: number | undefined,
  what: string,
  out: Flag,
): number | null {
  if (at === undefined || isEmpty(cells[at])) return null;
  const value = fileNumber(cells[at]);
  if (value === null) out.problem ??= `The ${what} "${cellText(cells[at])}" is not a number`;
  else if (value < 0) out.problem ??= `The ${what} is below zero`;
  return value;
}

/** Where each chosen heading sits in the heading row. */
function columnsOf(grid: FileGrid, file: StockFile, mapping: StockMapping): Columns {
  const headings = (grid[file.top] ?? []).map((cell) => headingKey(cellText(cell)));
  const at = (field: StockField): number | undefined => {
    // A heading of no letters or digits has an empty key, as a blank cell has: it names no column.
    const key = headingKey(mapping[field] ?? '');
    const index = key === '' ? -1 : headings.indexOf(key);
    return index >= 0 ? index : undefined;
  };
  return Object.fromEntries(STOCK_FIELDS.map((field) => [field, at(field)])) as Columns;
}

const ONE_ROW = 'One spare is one row; add the rows up in the file and upload again';

/** What is wrong with the code and the name, if anything; `seen` remembers the row each code first came on. */
function identityProblem(
  code: string,
  name: string,
  row: number,
  seen: Map<string, number>,
): string | null {
  if (code === '') return 'The spare code is empty';
  if (code.length > 60) return 'The spare code is longer than 60 characters';
  const first = seen.get(code.toLowerCase());
  if (first === undefined) seen.set(code.toLowerCase(), row);
  if (name === '') return 'The spare name is empty';
  if (name.length > 200) return 'The spare name is longer than 200 characters';
  return first === undefined ? null : `The code ${code} is already on row ${first}. ${ONE_ROW}`;
}

function readRow(
  cells: FileCell[],
  cols: Columns,
  row: number,
  seen: Map<string, number>,
): StockFileRow {
  const text = (at: number | undefined): string => (at === undefined ? '' : cellText(cells[at]));
  const code = text(cols.code);
  const name = text(cols.name);
  const out: Flag = { problem: identityProblem(code, name, row, seen) };
  const stock = numberOr(cells, cols.stock, 'stock quantity', out);
  if (stock === null) out.problem ??= 'The stock quantity is empty';
  const minQty = numberOr(cells, cols.minQty, 'minimum stock', out);
  const unitCost = numberOr(cells, cols.unitCost, 'price', out);
  const unit = text(cols.unit);
  if (unit.length > 20) out.problem ??= 'The unit is longer than 20 characters';
  return {
    row,
    code,
    name,
    stock,
    unit: unit === '' ? null : unit,
    minQty,
    unitCost,
    problem: out.problem,
  };
}

/** Every data row under the headings, each with its problem if it has one. The mapping must already fit. */
export function readStockRows(
  grid: FileGrid,
  file: StockFile,
  mapping: StockMapping,
): StockFileRow[] | FileProblem {
  const cols = columnsOf(grid, file, mapping);
  const seen = new Map<string, number>();
  const rows: StockFileRow[] = [];
  for (let i = file.top + 1; i < grid.length; i++) {
    const cells = grid[i] ?? [];
    if (!cells.every(isEmpty)) rows.push(readRow(cells, cols, i + 1, seen));
  }
  // The first row of a repeated code is as doubtful as the second: neither figure is the spare's stock.
  for (const row of rows) {
    const first = seen.get(row.code.toLowerCase());
    if (first === undefined || first === row.row) continue;
    const head = rows.find((other) => other.row === first);
    if (head) head.problem ??= `The code ${row.code} is on row ${row.row} too. ${ONE_ROW}`;
  }
  if (rows.length === 0) return { problem: 'The file has headings but no rows under them.' };
  if (rows.length > STOCK_MAX_ROWS)
    return { problem: `The file has ${rows.length} rows; one file can hold ${STOCK_MAX_ROWS}.` };
  return rows;
}
