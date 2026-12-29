import { z } from 'zod';
import { SETUP_TEMPLATE_STEPS } from './setup.js';

/**
 * The setup sheet (S90, ADR 0362): Excel inside Uptimo. A tab per list, its columns the list's own template. Each row is
 * kept on the company's server as it is typed: a row with every must-fill cell is saved through the list's own loader;
 * one that is not complete stays a draft, even across days; one the loader refuses says why and stays to be fixed.
 */

/** The most rows one tab of the sheet holds, and one save may carry (a paste of a whole Excel list). */
export const SETUP_SHEET_MAX_ROWS = 1000;

export const setupSheetStates = ['draft', 'saved', 'problem'] as const;
export type SetupSheetState = (typeof setupSheetStates)[number];

export const setupSheetRowSchema = z
  .object({
    /** The sheet's own row number, 1 for the first row under the example. */
    row: z.number().int().min(1).max(SETUP_SHEET_MAX_ROWS),
    /** The cells in the template's column order. */
    cells: z.array(z.string()),
    state: z.enum(setupSheetStates),
    /** What Uptimo says about the row: "Saved", "Fill Machine code to save", the loader's reason. */
    message: z.string(),
  })
  .strict();
export type SetupSheetRow = z.infer<typeof setupSheetRowSchema>;

export const setupSheetSchema = z
  .object({
    step: z.enum(SETUP_TEMPLATE_STEPS),
    rows: z.array(setupSheetRowSchema),
    /** Rows of this list Uptimo holds, typed here or anywhere else (its page, a file). */
    inUptimo: z.number().int(),
    /** The codes a column that names another list can take: that list's entries in Uptimo, by column key. */
    choices: z.record(z.string(), z.array(z.string())),
  })
  .strict();
export type SetupSheet = z.infer<typeof setupSheetSchema>;

/** One save: the rows as they stand now. A row whose cells are all empty is taken off the sheet. */
export const setupSheetSaveSchema = z
  .object({
    rows: z
      .array(
        z
          .object({
            row: z.number().int().min(1).max(SETUP_SHEET_MAX_ROWS),
            cells: z.array(z.string().max(500)).max(40),
          })
          .strict(),
      )
      .min(1)
      .max(SETUP_SHEET_MAX_ROWS),
  })
  .strict();
export type SetupSheetSave = z.infer<typeof setupSheetSaveSchema>;

export const setupSheetSavedSchema = z.object({ rows: z.array(setupSheetRowSchema) }).strict();
export type SetupSheetSaved = z.infer<typeof setupSheetSavedSchema>;

/** The loaders and help lines speak of files ("Load the Segments file first"); on the sheet the same list is a tab. */
export const onSheet = (text: string): string =>
  text
    .replace(/\bLoad the (.+?) file first\b/g, 'Save it on the $1 tab first')
    .replace(/\b(\w+) file\b/g, '$1 tab');

/** One quoted cell from `start` (just past its opening quote): its text and where reading goes on. */
function quotedCell(text: string, start: number): { cell: string; next: number } {
  let cell = '';
  let i = start;
  while (i < text.length) {
    if (text[i] !== '"') cell += text[i++];
    else if (text[i + 1] === '"') {
      cell += '"';
      i += 2;
    } else return { cell, next: i + 1 };
  }
  return { cell, next: i };
}

/**
 * Text copied from Excel or Google Sheets: rows on lines, cells split by tabs. A cell in quotes may hold a tab or a line
 * break of its own, with "" for a quote mark. The trailing line break Excel adds is dropped.
 */
export function pastedGrid(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let i = 0;
  while (i < text.length) {
    const ch = text[i]!;
    if (ch === '"' && cell === '') {
      const quoted = quotedCell(text, i + 1);
      cell = quoted.cell;
      i = quoted.next;
      continue;
    }
    i += 1;
    if (ch === '\t') {
      row.push(cell);
      cell = '';
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && text[i] === '\n') i += 1;
      rows.push([...row, cell]);
      row = [];
      cell = '';
    } else cell += ch;
  }
  if (cell !== '' || row.length > 0) rows.push([...row, cell]);
  return rows;
}
