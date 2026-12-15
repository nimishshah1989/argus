import type { FlowMetrics, FlowPersonMonth } from '@uptimo/domain/workflow';

/** The figures that only fill in once people use Start and Stop on their jobs. */
export const LOGGED_FACTS = ['response', 'handsOn', 'paused', 'logged', 'shared'] as const;
export type LoggedFact = (typeof LOGGED_FACTS)[number];

const hasData: Record<LoggedFact, (m: FlowMetrics) => boolean> = {
  response: (m) => m.response.coverage.rows > 0,
  handsOn: (m) => m.handsOn.coverage.rows > 0,
  paused: (m) => m.pausedJobs > 0 || m.pauses > 0,
  logged: (m) => m.loggedMin > 0,
  shared: (m) => m.sharedJobs > 0,
};

/** The figures with nothing behind them this month: the page drops them and says so once. */
export function quietFacts(m: FlowMetrics): Set<LoggedFact> {
  return new Set(LOGGED_FACTS.filter((id) => !hasData[id](m)));
}

/** Only the people who logged some work: a row of empty days is clutter, counted in one line instead. */
export function engaged<P extends { person: Pick<FlowPersonMonth, 'workedMin'> }>(
  rows: P[],
): { shown: P[]; idle: number } {
  const shown = rows.filter((r) => r.person.workedMin > 0);
  return { shown, idle: rows.length - shown.length };
}
