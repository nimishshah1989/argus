import type { TicketEvent } from '../api.js';

/** The most a task's machine-stopped minutes may hold, as the server stores them: a day. */
const TASK_DOWN_MAX = 1440;
const MINUTE = 60_000;

export interface TaskStart {
  at: Date;
  /** The answer given at Start (Bhaven's note D10); undefined on a task started before the question existed. */
  machineStopped: boolean | undefined;
}

/** A follow-up task's first start or pickup, with the "is the machine stopped?" answer given then. */
export function taskStart(events: TicketEvent[]): TaskStart | null {
  const first = events.find((event) => event.type === 'start' || event.type === 'pickup');
  if (!first) return null;
  return { at: new Date(first.at), machineStopped: first.machineStopped ?? undefined };
}

/**
 * The follow-up downtime the server will store when the task is done at `finish`, by the domain's own rule (close.ts
 * `clockedDownMin`): start to finish with pauses inside when the machine was stopped, 0 when it ran, null when the
 * question was never asked.
 */
export function taskDownMin(start: TaskStart | null, finish: Date): number | null {
  if (start?.machineStopped === undefined) return null;
  if (!start.machineStopped) return 0;
  const minutes = Math.round((finish.getTime() - start.at.getTime()) / MINUTE);
  return Math.min(TASK_DOWN_MAX, Math.max(0, minutes));
}

/** The parent breakdown's follow-up downtime: the machine-stopped minutes of its done tasks, summed; null when none. */
export function followUpDownMin(tasks: { taskDownMin: number | null }[]): number | null {
  const minutes = tasks.map((task) => task.taskDownMin).filter((m): m is number => m !== null);
  return minutes.length ? minutes.reduce((sum, m) => sum + m, 0) : null;
}
