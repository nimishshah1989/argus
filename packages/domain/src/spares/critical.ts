/**
 * Critical spare candidates (ADR 0090, point 8): used on three or more jobs in ninety days, or a job waited for it.
 * A candidate is a question for a supervisor; the answer, yes or no, is kept and not asked again.
 */
export const CRITICAL_JOBS = 3;
export const CRITICAL_DAYS = 90;

export interface CriticalFacts {
  critical: boolean;
  decided: boolean;
  active: boolean;
  pending: boolean;
  /** Jobs that used it in the last ninety days. */
  jobs: number;
  /** Jobs that waited for a spare and then used it. */
  waits: number;
}

export function isCriticalCandidate(facts: CriticalFacts): boolean {
  if (facts.critical || facts.decided || !facts.active || facts.pending) return false;
  return facts.jobs >= CRITICAL_JOBS || facts.waits > 0;
}
