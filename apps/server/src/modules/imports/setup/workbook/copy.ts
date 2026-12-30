import type { SetupRow, SetupTemplateStep, SetupWorkbookResult } from '@uptimo/shared';
import type { NotedRow } from './build.js';

/** Uptimo's word on one row of a checked file, as the person reads it in the "Uptimo says" column. */
export function rowStatus(row: SetupRow): { status: string; ok: boolean } {
  if (row.state === 'error')
    return { status: `⚠ ${row.problem ?? 'This row cannot be saved'}`, ok: false };
  if (row.state === 'same') return { status: '✓ Already in Uptimo', ok: true };
  if (row.state === 'change')
    return { status: `Will change: ${row.changed.join(', ') || 'details'}`, ok: true };
  return { status: 'Will be added when you load the file', ok: true };
}

/** The checked file's rows, tab by tab, ready to be written back into a copy of the workbook. */
export function notedCopy(result: SetupWorkbookResult): {
  noted: Partial<Record<SetupTemplateStep, NotedRow[]>>;
  problems: string[];
} {
  const noted: Partial<Record<SetupTemplateStep, NotedRow[]>> = {};
  const problems: string[] = [];
  for (const tab of result.tabs) {
    if (tab.problem) problems.push(`${tab.tab} tab was not read: ${tab.problem}`);
    noted[tab.step] = tab.rows.map((row) => ({
      row: row.row,
      cells: row.cells,
      ...rowStatus(row),
    }));
  }
  return { noted, problems };
}
