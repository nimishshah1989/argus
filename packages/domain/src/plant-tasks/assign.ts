/**
 * Who gets a repeating task's day (ADR 0450). The series names a person and, if it likes, a backup. A person on
 * approved full-day leave that day is passed over; when both are away, or the person has left, the task is raised
 * unassigned and shows in the supervisor's open list. The reason is kept on the raise, so the history says why.
 */
export type AssignReason = 'assignee' | 'backup' | 'assigneeAway' | 'bothAway' | 'noneNamed';

export interface AssignInput {
  assigneeId: string | null;
  backupId: string | null;
  /** The people on approved full-day leave that day. */
  away: ReadonlySet<string>;
  /** The people who still work here (active); a person who has left is treated as away. */
  active: ReadonlySet<string>;
}

export function assignFor(input: AssignInput): { personId: string | null; reason: AssignReason } {
  const free = (id: string | null): id is string =>
    id != null && input.active.has(id) && !input.away.has(id);
  if (input.assigneeId == null && input.backupId == null)
    return { personId: null, reason: 'noneNamed' };
  if (free(input.assigneeId)) return { personId: input.assigneeId, reason: 'assignee' };
  if (free(input.backupId)) return { personId: input.backupId, reason: 'backup' };
  return {
    personId: null,
    reason: input.backupId == null ? 'assigneeAway' : 'bothAway',
  };
}

/** A task's checklist counts: how many points are answered, and whether every point is answered. */
export function checklistProgress(checks: readonly { ok?: boolean | null }[]): {
  done: number;
  total: number;
  complete: boolean;
} {
  const done = checks.filter((c) => c.ok === true || c.ok === false).length;
  return { done, total: checks.length, complete: done === checks.length };
}
