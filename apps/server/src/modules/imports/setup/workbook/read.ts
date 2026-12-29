import readXlsxFile from 'read-excel-file/node';
import {
  SETUP_WORKBOOK_STEPS,
  WORKBOOK_COMPANY_QUESTIONS,
  WORKBOOK_COMPANY_TAB,
  WORKBOOK_EXAMPLE_MARK,
  WORKBOOK_HELP_MARK,
  WORKBOOK_STATUS_HEADER,
  SETUP_ASKED_STEPS,
  setupHeaderKey,
  setupRowUntouched,
  workbookKeptQuestion,
  type SetupTargets,
  type SetupTemplateStep,
} from '@uptimo/shared';
import { readTable, type Grid, type Table } from '../file.js';
import { tabName } from './build.js';

/** One list tab as read: its rows, or why the tab as a whole could not be read. Tabs with no rows are left out. */
export type WorkbookTab = { step: SetupTemplateStep; tab: string } & (
  { table: Table; problem: null } | { table: null; problem: string }
);

export interface Workbook {
  targets: SetupTargets | null;
  tabs: WorkbookTab[];
}

const NO_ROWS = 'The file has headings but no rows under them.';
const key = (value: unknown): string => setupHeaderKey(String(value ?? ''));
const blank = (row: readonly unknown[]): boolean =>
  row.every((cell) => cell === null || cell === undefined || String(cell).trim() === '');

/**
 * The tab as the list's own reader expects it: Uptimo's column, the help row and the example row are emptied, not
 * removed, so every row keeps the number the person sees in Excel.
 */
export function cleanGrid(grid: Grid): Grid {
  const top = grid.findIndex((row) => !blank(row));
  if (top < 0) return grid;
  const status = grid[top]!.findIndex((cell) => key(cell) === key(WORKBOOK_STATUS_HEADER));
  const skipped = new Set([key(WORKBOOK_HELP_MARK), key(WORKBOOK_EXAMPLE_MARK)]);
  return grid.map((row, i) => {
    if (i < top) return row;
    if (status < 0) return row;
    if (i > top && skipped.has(key(row[status]))) return row.map(() => null);
    return row.map((cell, c) => (c === status ? null : cell));
  });
}

function readTab(step: SetupTemplateStep, tab: string, grid: Grid): WorkbookTab | null {
  const read = readTable(step, cleanGrid(grid));
  if ('problem' in read) {
    if (read.problem === NO_ROWS || read.problem === 'The file is empty.') return null;
    return { step, tab, table: null, problem: read.problem };
  }
  // A machine row the workbook listed and the person left as it came is not a row to load (S83).
  const rows = read.rows.filter(
    (row) => row.problem !== null || !setupRowUntouched(step, row.values),
  );
  return rows.length ? { step, tab, table: { ...read, rows }, problem: null } : null;
}

const count = (value: unknown): number | null => {
  const n = Number(String(value ?? '').trim());
  return Number.isInteger(n) && n >= 0 && n <= 100_000 && String(value ?? '').trim() !== ''
    ? n
    : null;
};

/** What the "Your company" tab says; null when the tab is missing or nothing on it is answered. */
export function readTargets(grid: Grid | undefined): SetupTargets | null {
  if (!grid) return null;
  const answers = new Map(grid.map((row) => [key(row[0]), row[1]]));
  const machines = count(answers.get(key(WORKBOOK_COMPANY_QUESTIONS.machines)));
  const people = count(answers.get(key(WORKBOOK_COMPANY_QUESTIONS.people)));
  const notKept = SETUP_WORKBOOK_STEPS.filter(
    (step) =>
      SETUP_ASKED_STEPS.includes(step) &&
      key(answers.get(key(workbookKeptQuestion(tabName(step))))) === 'no',
  );
  return machines === null && people === null && notKept.length === 0
    ? null
    : { machines, people, notKept };
}

/** Every tab of the workbook, or why the file could not be opened at all. */
export async function readWorkbook(bytes: Buffer): Promise<Workbook | { problem: string }> {
  let sheets: { sheet: string; data: Grid }[];
  try {
    sheets = (await readXlsxFile(bytes)) as { sheet: string; data: Grid }[];
  } catch {
    return { problem: 'This file could not be opened. Save it again as .xlsx and load it.' };
  }
  const byName = new Map(sheets.map((s) => [key(s.sheet), s.data]));
  const tabs = SETUP_WORKBOOK_STEPS.flatMap((step) => {
    const grid = byName.get(key(tabName(step)));
    const tab = grid && readTab(step, tabName(step), grid);
    return tab ? [tab] : [];
  });
  const targets = readTargets(byName.get(key(WORKBOOK_COMPANY_TAB)));
  if (tabs.length === 0 && !targets)
    return {
      problem:
        'No list in this file has rows to load. Use the setup workbook from Uptimo and fill at least one tab.',
    };
  return { targets, tabs };
}
