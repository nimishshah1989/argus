import type { SetupSheetRow, SetupSheetState } from '@uptimo/shared/setup-sheet';

/** Empty rows kept at the foot of a tab, so there is always somewhere to type or paste. */
export const SPARE_ROWS = 5;

/** One row of the sheet as the screen holds it: the cells typed, and Uptimo's last word on them. */
export interface GridRow {
  row: number;
  cells: string[];
  /** `empty` until something is typed; then what the server last said. */
  state: SetupSheetState | 'empty';
  message: string;
  /** Typed into since the last save. */
  dirty: boolean;
  saving: boolean;
  /** The last save never reached the server. */
  failed: boolean;
}

export const isEmptyRow = (cells: readonly string[]): boolean =>
  cells.every((cell) => !cell.trim());

const blankRow = (row: number, width: number): GridRow => ({
  row,
  cells: Array<string>(width).fill(''),
  state: 'empty',
  message: '',
  dirty: false,
  saving: false,
  failed: false,
});

const padded = (cells: readonly string[], width: number): string[] =>
  Array.from({ length: width }, (_, i) => cells[i] ?? '');

/** At least `spare` empty rows at the foot, numbered on from the last row. */
export function withSpare(rows: GridRow[], width: number, spare = SPARE_ROWS): GridRow[] {
  let trailing = 0;
  for (
    let i = rows.length - 1;
    i >= 0 && rows[i]!.state === 'empty' && isEmptyRow(rows[i]!.cells);
    i--
  )
    trailing += 1;
  const last = rows.at(-1)?.row ?? 0;
  const more = Math.max(0, spare - trailing);
  return [...rows, ...Array.from({ length: more }, (_, i) => blankRow(last + i + 1, width))];
}

/** The tab as the server keeps it, in row order, with spare rows after. */
export function gridRows(
  kept: readonly SetupSheetRow[],
  width: number,
  spare = SPARE_ROWS,
): GridRow[] {
  // Rows are numbered from 1 with no gaps, as in Excel: a row emptied earlier comes back blank.
  const byRow = new Map(kept.map((r) => [r.row, r]));
  const last = Math.max(0, ...kept.map((r) => r.row));
  const rows = Array.from({ length: last }, (_, i): GridRow => {
    const r = byRow.get(i + 1);
    return r
      ? {
          ...blankRow(r.row, width),
          cells: padded(r.cells, width),
          state: r.state,
          message: r.message,
        }
      : blankRow(i + 1, width);
  });
  return withSpare(rows, width, spare);
}

/** One cell typed: the row is marked to save when it is left. */
export function setCell(rows: GridRow[], index: number, col: number, value: string): GridRow[] {
  return rows.map((r, i) =>
    i === index ? { ...r, cells: r.cells.map((c, j) => (j === col ? value : c)), dirty: true } : r,
  );
}

/**
 * Rows pasted from Excel, written from the cell pasted into, across and down; cells past the last column are left out.
 * Says which row numbers changed, so they are saved at once.
 */
export function pasteInto(
  rows: GridRow[],
  at: { index: number; col: number },
  grid: readonly (readonly string[])[],
  width: number,
): { rows: GridRow[]; touched: number[] } {
  let next = rows;
  const need = at.index + grid.length - next.length;
  if (need > 0) next = withSpare(next, width, need + countTrailingEmpty(next));
  next = next.map((r, i) => {
    const line = grid[i - at.index];
    if (!line) return r;
    const cells = r.cells.map((c, j) =>
      j >= at.col && j - at.col < line.length ? line[j - at.col]!.trim() : c,
    );
    return { ...r, cells, dirty: true };
  });
  const touched = grid.map((_, k) => next[at.index + k]!.row);
  return { rows: withSpare(next, width), touched };
}

function countTrailingEmpty(rows: GridRow[]): number {
  let n = 0;
  for (
    let i = rows.length - 1;
    i >= 0 && isEmptyRow(rows[i]!.cells) && rows[i]!.state === 'empty';
    i--
  )
    n += 1;
  return n;
}

/** The server's word on rows just sent; a row sent empty comes back as nothing and turns blank again. */
export function afterSave(
  rows: GridRow[],
  sent: readonly number[],
  saved: readonly SetupSheetRow[],
): GridRow[] {
  const said = new Map(saved.map((r) => [r.row, r]));
  return rows.map((r) => {
    if (!sent.includes(r.row)) return r;
    const back = said.get(r.row);
    if (!back) return { ...r, state: 'empty', message: '', saving: false, failed: false };
    // A saved person keeps no copy here (ADR 0362); the screen shows what was typed until the tab is opened again.
    // A row typed into again while it saved keeps what is typed now; it saves again when it is left.
    const cells = r.dirty || !back.cells.length ? r.cells : padded(back.cells, r.cells.length);
    return { ...r, cells, state: back.state, message: back.message, saving: false, failed: false };
  });
}
