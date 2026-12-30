import type { SetupListProgress, SetupWorkbookProgress } from '@uptimo/shared/setup-workbook';

/** The page's two groups (S89): the lists that make up the percentage, then the good-to-have ones. */
export function progressGroups(progress: SetupWorkbookProgress): {
  must: SetupListProgress[];
  nice: SetupListProgress[];
} {
  return {
    must: progress.lists.filter((l) => l.must),
    nice: progress.lists.filter((l) => !l.must),
  };
}

/** Rows a must-have list still needs: against its total when it has one, else one row. */
const rowsLeft = (l: SetupListProgress): number =>
  l.total === null ? 1 : Math.max(l.total - l.done, 0);

/**
 * The two must-have lists with the most rows still to add (39 machines before an empty shift list). A list with rows
 * but no total to count against is not a gap: 199 machines held is not "machines missing" (ADR 0361 rule 7).
 */
export function biggestGaps(progress: SetupWorkbookProgress): SetupListProgress[] {
  return progress.lists
    .filter((l) => l.must && (l.state === 'empty' || (l.percent !== null && l.percent < 100)))
    .sort((a, b) => rowsLeft(b) - rowsLeft(a))
    .slice(0, 2);
}

/** Rows the last loads could not save, over every list. */
export const rowsToFix = (progress: SetupWorkbookProgress): number =>
  progress.lists.reduce((sum, l) => sum + l.toFix, 0);

/** A bar's tone: done, under way, or not started. */
export function barTone(line: SetupListProgress): 'good' | 'part' | 'none' {
  const percent = line.percent ?? 0;
  if (line.state === 'not-kept' || percent >= 100) return 'good';
  return percent > 0 || line.done > 0 ? 'part' : 'none';
}

/** How many rows of a checked workbook pressing Load would write. */
export function rowsToLoad(tabs: readonly { counts: { new: number; change: number } }[]): number {
  return tabs.reduce((sum, tab) => sum + tab.counts.new + tab.counts.change, 0);
}

/** A tab's problems as the person fixes them: row number first, the first few only. */
export function firstProblems(
  rows: readonly { row: number; state: string; problem: string | null }[],
  most = 3,
): { shown: { row: number; problem: string }[]; more: number } {
  const bad = rows
    .filter((r) => r.state === 'error')
    .map((r) => ({ row: r.row, problem: r.problem ?? '' }));
  return { shown: bad.slice(0, most), more: Math.max(0, bad.length - most) };
}

/** A company in use: the must-have lines that still miss something, in the page's order (ADR 0361 rule 7). */
export const liveGaps = (progress: SetupWorkbookProgress): SetupListProgress[] =>
  progress.lists.filter((l) => l.must && (l.missing !== '' || l.toFix > 0));

/** What the company holds, for the lead: the must-have lists that have rows ("199 machines, 73 people"). */
export const heldLists = (progress: SetupWorkbookProgress): SetupListProgress[] =>
  progress.lists.filter((l) => l.must && l.step !== 'pm-plans' && l.done > 0);
