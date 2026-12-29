import { SETUP_TEMPLATES, setupHeaderKey, type SetupTemplateStep } from '@uptimo/shared/setup';
import { columnWords, guessColumns } from '@uptimo/shared/setup-columns';

/**
 * Column matching on the screen (S83, ADR 0342): the top of a company's own file, what our rules propose for each of
 * its columns, and the layout a person confirmed before, remembered on this computer for the next file.
 */

/** A cell as the browser's reader gives it. */
export type HeadCell = string | number | boolean | Date | null | undefined;

/** One column of the company's file, as the matching table shows it. */
export interface FileColumn {
  /** The column's place in the file, from 0. */
  at: number;
  /** Its heading; a column with no heading is named by its letter. */
  heading: string;
  /** Up to three values from the first rows. */
  values: string[];
  /** The template key it is read as; null = left out. */
  key: string | null;
}

export interface FileHead {
  columns: FileColumn[];
  /** Rows under the headings that say anything. */
  rows: number;
}

const isEmpty = (cell: HeadCell): boolean =>
  cell === null || cell === undefined || (typeof cell === 'string' && cell.trim() === '');

const text = (cell: HeadCell): string =>
  cell instanceof Date ? cell.toISOString().slice(0, 10) : String(cell ?? '').trim();

/** A, B … Z, AA: the column as a spreadsheet names it. */
export function columnLetter(at: number): string {
  let n = at + 1;
  let letters = '';
  while (n > 0) {
    letters = String.fromCharCode(65 + ((n - 1) % 26)) + letters;
    n = Math.floor((n - 1) / 26);
  }
  return letters;
}

/** The headings (the first row that says anything, as the server reads it) and a few values under each. */
export function fileHead(grid: readonly (readonly HeadCell[])[]): FileHead | null {
  const top = grid.findIndex((row) => row.some((cell) => !isEmpty(cell)));
  if (top < 0) return null;
  const body = grid.slice(top + 1).filter((row) => row.some((cell) => !isEmpty(cell)));
  const width = Math.max(...[grid[top]!, ...body].map((row) => row.length));
  const columns: FileColumn[] = [];
  for (let at = 0; at < width; at++) {
    const heading = text(grid[top]![at]);
    const all = body.map((row) => text(row[at]));
    if (!heading && all.every((v) => v === '')) continue;
    columns.push({ at, heading, values: all.filter(Boolean).slice(0, 3), key: null });
  }
  return { columns, rows: body.length };
}

/** True when every heading is the template's own and every column that must be filled is there: nothing to ask. */
export function isTemplate(step: SetupTemplateStep, head: FileHead): boolean {
  const own = new Set(SETUP_TEMPLATES[step].map((c) => setupHeaderKey(c.header)));
  const said = head.columns.map((c) => setupHeaderKey(c.heading));
  if (said.some((h) => !own.has(h))) return false;
  return SETUP_TEMPLATES[step]
    .filter((c) => c.required)
    .every((c) => said.includes(setupHeaderKey(c.header)));
}

/** The layout a person confirmed for files of this list: heading (as the rules spell it) to key, '' = left out. */
export type Layout = Record<string, string>;

const LAYOUT_KEY = (scope: string, step: SetupTemplateStep): string =>
  `uptimo.setup-columns.${scope}.${step}`;

export function rememberedLayout(scope: string, step: SetupTemplateStep): Layout {
  try {
    const raw = window.localStorage.getItem(LAYOUT_KEY(scope, step));
    const parsed: unknown = raw ? JSON.parse(raw) : {};
    return parsed && typeof parsed === 'object' ? (parsed as Layout) : {};
  } catch {
    return {};
  }
}

export function rememberLayout(
  scope: string,
  step: SetupTemplateStep,
  columns: readonly FileColumn[],
): void {
  const layout = rememberedLayout(scope, step);
  for (const c of columns) if (c.heading) layout[columnWords(c.heading)] = c.key ?? '';
  try {
    window.localStorage.setItem(LAYOUT_KEY(scope, step), JSON.stringify(layout));
  } catch {
    // A full or blocked store only means the next file is proposed again.
  }
}

/** The proposal for each column: what the person chose for this heading before, else what the rules say. */
export function proposeColumns(
  step: SetupTemplateStep,
  head: FileHead,
  layout: Layout = {},
): FileColumn[] {
  const known = new Set(SETUP_TEMPLATES[step].map((c) => c.key));
  const guesses = guessColumns(
    step,
    head.columns.map((c) => c.heading),
    head.columns.map((c) => c.values),
  );
  const out = head.columns.map((c, i) => {
    const before = c.heading ? layout[columnWords(c.heading)] : undefined;
    if (before === '') return { ...c, key: null };
    if (before !== undefined && known.has(before)) return { ...c, key: before };
    return { ...c, key: guesses[i]!.key };
  });
  // A remembered choice can collide with a guess; the remembered one keeps the key.
  const seen = new Set<string>();
  const remembered = (c: FileColumn): boolean =>
    !!c.heading && layout[columnWords(c.heading)] === c.key;
  const order = [...out].sort((a, b) => Number(remembered(b)) - Number(remembered(a)));
  for (const c of order) {
    if (c.key === null) continue;
    if (seen.has(c.key)) c.key = null;
    else seen.add(c.key);
  }
  return out;
}

/** One key per column of the file, by place, for the preview: a column the table does not list is left out. */
export function keysByPlace(columns: readonly FileColumn[]): (string | null)[] {
  const width = Math.max(0, ...columns.map((c) => c.at + 1));
  const keys: (string | null)[] = Array.from({ length: width }, () => null);
  for (const c of columns) keys[c.at] = c.key;
  return keys;
}
