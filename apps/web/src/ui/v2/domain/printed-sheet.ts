import type { Sheet } from '@uptimo/shared/xlsx';
import type { PrintedTable } from './printed-table.js';

/** Excel refuses these in a sheet name. */
const SHEET_FORBIDDEN = /[[\]:*?/\\]/g;

/** A file name a download can carry: letters, digits and dashes. */
export function fileOf(title: string): string {
  const slug = title
    .replace(/[^A-Za-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60);
  return slug || 'table';
}

/**
 * Every printed table's own Excel (Bhaven's review row 66: the old tool exported each table on its pages): the
 * engine's header, then every row (not only the page on screen), numbers as numbers at full precision, the rest as
 * printed. A column with no heading keeps its place.
 */
export function printedSheet(table: PrintedTable): Sheet {
  const name = table.title.replace(SHEET_FORBIDDEN, ' ').trim() || 'Table';
  const header = table.header.map((h) => h.label);
  const rows = table.rows.map((cells) =>
    table.header.map((h, at) => {
      const cell = cells[at];
      if (!cell) return '';
      return h.numeric && typeof cell.sort === 'number' && Number.isFinite(cell.sort)
        ? cell.sort
        : cell.text;
    }),
  );
  return { name, rows: [header, ...rows] };
}
