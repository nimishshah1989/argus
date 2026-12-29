import { readSheet } from 'read-excel-file/node';
import { parseCsv } from '@uptimo/shared/csv-grid';
import {
  SETUP_MAX_ROWS,
  SETUP_TEMPLATES,
  frequencyDays,
  setupHeaderKey,
  type SetupColumn,
  type SetupTemplateStep,
} from '@uptimo/shared';

/** A cell as a spreadsheet holds it. A CSV only ever has text. */
export type Cell = string | number | boolean | Date | null;
export type Grid = Cell[][];

/** One data row of an uploaded file: where it sat, what each cell said, and the values by contract key. */
export interface TableRow {
  row: number;
  cells: Record<string, string>;
  values: Record<string, string>;
  /** A cell that could not be read as its column's kind; the row is not loaded. */
  problem: string | null;
  /** The page of the document the row was read from (ADR 0136); absent for a spreadsheet's row. */
  page?: number;
}

export interface Table {
  headers: string[];
  rows: TableRow[];
}

/** The whole file is refused: a person fixes the file, nothing is half-read. */
export interface FileProblem {
  problem: string;
}

export const STEP_NAMES: Record<SetupTemplateStep, string> = {
  segments: 'Segments',
  groups: 'Groups',
  machines: 'Machines',
  shifts: 'Shifts',
  people: 'People',
  services: 'Services',
  'pm-plans': 'PM plans',
  glossary: 'Glossary',
  'pm-checklists': 'PM checklists',
  lists: 'Lists',
  'pm-types': 'PM types',
  'service-types': 'Service types',
  'duty-roster': 'Duty roster',
  logins: 'Logins',
  'escalation-ladder': 'Escalation ladder',
  sla: 'Severity and SLA',
  figures: 'Figures and targets',
};

const isZip = (bytes: Buffer): boolean =>
  bytes.subarray(0, 4).equals(Buffer.from('504b0304', 'hex'));

/** A CSV's text. Excel's plain "CSV" is not UTF-8: read as if it were, a name with an accent or in Gujarati is garbled. */
function csvText(bytes: Buffer): string | null {
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    return null;
  }
}

/** The first sheet of an Excel workbook, or the rows of a CSV. Anything else is refused by name. */
export async function readGrid(bytes: Buffer): Promise<Grid | FileProblem> {
  if (isZip(bytes)) {
    try {
      return (await readSheet(bytes)) as Grid;
    } catch {
      return {
        problem: 'This Excel file could not be opened. Save it again as .xlsx and upload it.',
      };
    }
  }
  if (bytes.includes(0))
    return { problem: 'Upload an Excel file (.xlsx) or a CSV file. Old .xls files are not read.' };
  const text = csvText(bytes);
  if (text === null)
    return {
      problem:
        'This CSV is not saved as UTF-8, so some letters would be read wrongly. In Excel choose "CSV UTF-8" or save as .xlsx, and upload it again.',
    };
  return parseCsv(text);
}

const pad = (n: number): string => String(n).padStart(2, '0');
const isoDay = (date: Date): string =>
  `${date.getUTCFullYear()}-${pad(date.getUTCMonth() + 1)}-${pad(date.getUTCDate())}`;
/** Excel counts days from 30 Dec 1899. */
const serialDay = (serial: number): string =>
  isoDay(new Date(Date.UTC(1899, 11, 30) + Math.floor(serial) * 86_400_000));

function dayText(cell: Cell): string | null {
  if (cell instanceof Date) return isoDay(cell);
  if (typeof cell === 'number') return cell > 0 && cell < 2_958_466 ? serialDay(cell) : null;
  const text = String(cell).trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(text)) return text;
  // India writes the day first: 14-11-2026, 14/11/2026, 14.11.2026, or with a short year, 14/11/26.
  const dmy = /^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4}|\d{2})$/.exec(text);
  if (!dmy) return null;
  const year = dmy[3]!.length === 2 ? `20${dmy[3]}` : dmy[3];
  return `${year}-${pad(Number(dmy[2]))}-${pad(Number(dmy[1]))}`;
}

function clockText(cell: Cell): string | null {
  if (cell instanceof Date) return `${pad(cell.getUTCHours())}:${pad(cell.getUTCMinutes())}`;
  if (typeof cell === 'number') {
    if (cell < 0 || cell >= 1) return null;
    const minutes = Math.round(cell * 1440);
    return `${pad(Math.floor(minutes / 60) % 24)}:${pad(minutes % 60)}`;
  }
  const hm = /^(\d{1,2})[:.](\d{2})(?::\d{2})?$/.exec(String(cell).trim());
  return hm && Number(hm[1]) < 24 && Number(hm[2]) < 60 ? `${pad(Number(hm[1]))}:${hm[2]}` : null;
}

function choiceText(cell: Cell, column: SetupColumn): string | null {
  const said =
    typeof cell === 'boolean' ? (cell ? 'yes' : 'no') : String(cell).trim().toLowerCase();
  const hit = column.choices?.find((choice) => choice.toLowerCase() === said);
  if (hit === undefined) return null;
  return hit === 'Yes' ? 'true' : hit === 'No' ? 'false' : hit;
}

const plain = (cell: Cell): string =>
  cell instanceof Date ? isoDay(cell) : String(cell).trim().replace(/\s+/g, ' ');

const EXPECTED: Record<SetupColumn['kind'], (column: SetupColumn) => string> = {
  text: () => 'text',
  number: () => 'a number',
  day: () => 'a date like 2026-11-14',
  clock: () => 'a time like 07:00',
  choice: (column) => `one of ${column.choices?.join(', ')}`,
};

/** The cell as the settings contract reads it (a form's text), or null when it is not what the column holds. */
function coerce(cell: Cell, column: SetupColumn): string | null {
  if (column.kind === 'day') return dayText(cell);
  if (column.kind === 'clock') return clockText(cell);
  if (column.kind === 'choice') return choiceText(cell, column);
  const text = plain(cell);
  if (column.kind !== 'number' || /^-?\d+(\.\d+)?$/.test(text)) return text;
  // A plant's own file says how often in words ("Monthly", "Q"): the days are read from them (ADR 0342).
  const days = column.key === 'intervalDays' ? frequencyDays(text) : null;
  return days === null ? null : String(days);
}

const isEmpty = (cell: Cell | undefined): boolean =>
  cell === null || cell === undefined || (typeof cell === 'string' && cell.trim() === '');

function readRow(cells: Cell[], columns: (SetupColumn | undefined)[], row: number): TableRow {
  const out: TableRow = { row, cells: {}, values: {}, problem: null };
  columns.forEach((column, index) => {
    const cell = cells[index];
    if (!column || isEmpty(cell)) return;
    out.cells[column.header] = plain(cell as Cell);
    const value = coerce(cell as Cell, column);
    if (value !== null) out.values[column.key] = value;
    else
      out.problem ??= `"${column.header}" should be ${EXPECTED[column.kind](column)}, but the file says "${plain(cell as Cell)}"`;
  });
  const missing = columns.find(
    (c) => c?.required && !(c.key in out.values) && !(c.header in out.cells),
  );
  if (missing) out.problem ??= `"${missing.header}" is empty`;
  return out;
}

/** The headings must be the template's own: an unknown, repeated or missing one refuses the whole file. */
function matchHeaders(
  step: SetupTemplateStep,
  headings: Cell[],
): (SetupColumn | undefined)[] | FileProblem {
  const template = SETUP_TEMPLATES[step];
  const byKey = new Map(template.map((column) => [setupHeaderKey(column.header), column]));
  const names = template.map((column) => column.header).join(', ');
  const again = `Download the ${STEP_NAMES[step]} template again and copy your data into it.`;
  const seen = new Set<string>();
  const columns: (SetupColumn | undefined)[] = [];
  for (const heading of headings) {
    if (isEmpty(heading)) {
      columns.push(undefined);
      continue;
    }
    const column = byKey.get(setupHeaderKey(String(heading)));
    if (!column)
      return {
        problem: `Column "${plain(heading)}" is not part of the ${STEP_NAMES[step]} template. The template has: ${names}. ${again}`,
      };
    if (seen.has(column.key)) return { problem: `Column "${column.header}" appears twice.` };
    seen.add(column.key);
    columns.push(column);
  }
  const missing = template.find((column) => column.required && !seen.has(column.key));
  return missing ? { problem: `Column "${missing.header}" is missing. ${again}` } : columns;
}

/** A, B … Z, AA: the column as a spreadsheet names it. */
function columnLetter(index: number): string {
  let n = index + 1;
  let letters = '';
  while (n > 0) {
    letters = String.fromCharCode(65 + ((n - 1) % 26)) + letters;
    n = Math.floor((n - 1) / 26);
  }
  return letters;
}

/** A value under no heading would be dropped without a word, so it refuses the file instead. */
function strayValue(grid: Grid, top: number, columns: (SetupColumn | undefined)[]): string | null {
  for (let i = top + 1; i < grid.length; i++) {
    const at = grid[i]!.findIndex((cell, index) => !columns[index] && !isEmpty(cell));
    if (at >= 0)
      return `Row ${i + 1} has a value in column ${columnLetter(at)}, which has no heading. Give the column its heading from the template, or empty it.`;
  }
  return null;
}

/**
 * The person's own reading of a company's file (ADR 0342): one template key per column of the file, null for a column
 * left out. The headings themselves no longer matter; a required column nobody chose still refuses the file.
 */
function chosenColumns(
  step: SetupTemplateStep,
  keys: readonly (string | null)[],
): (SetupColumn | undefined)[] | FileProblem {
  const template = SETUP_TEMPLATES[step];
  const seen = new Set<string>();
  const columns: (SetupColumn | undefined)[] = [];
  for (const key of keys) {
    const column = key === null ? undefined : template.find((c) => c.key === key);
    if (column && seen.has(column.key))
      return { problem: `Two columns are both read as "${column.header}". Choose one.` };
    if (column) seen.add(column.key);
    columns.push(column);
  }
  const missing = template.find((column) => column.required && !seen.has(column.key));
  return missing
    ? { problem: `Choose which column of your file is "${missing.header}"; it must be filled.` }
    : columns;
}

/**
 * The first row that says anything is the headings; every later row that says anything is data. With `chosen` the
 * person has said what each column is, and a column they left out is not read at all.
 */
export function readTable(
  step: SetupTemplateStep,
  grid: Grid,
  chosen?: readonly (string | null)[],
): Table | FileProblem {
  const top = grid.findIndex((row) => row.some((cell) => !isEmpty(cell)));
  if (top < 0) return { problem: 'The file is empty.' };
  const columns = chosen ? chosenColumns(step, chosen) : matchHeaders(step, grid[top]!);
  if ('problem' in columns) return columns;
  const stray = chosen ? null : strayValue(grid, top, columns);
  if (stray) return { problem: stray };
  const rows: TableRow[] = [];
  for (let i = top + 1; i < grid.length; i++) {
    if (grid[i]!.every(isEmpty)) continue;
    rows.push(readRow(grid[i]!, columns, i + 1));
  }
  if (rows.length === 0) return { problem: 'The file has headings but no rows under them.' };
  if (rows.length > SETUP_MAX_ROWS)
    return { problem: `The file has ${rows.length} rows; one file can hold ${SETUP_MAX_ROWS}.` };
  return { headers: columns.flatMap((column) => (column ? [column.header] : [])), rows };
}
