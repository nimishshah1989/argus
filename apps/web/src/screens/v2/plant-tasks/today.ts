import { useQuery } from '@tanstack/react-query';
import { TASK_CHANNEL, type PlantTaskItem } from '@uptimo/shared';
import { addDays } from '@uptimo/domain/plant-tasks';
import { getConfig, getState } from '../../../api.js';
import { plantToday } from '../desk/model.js';
import { listTasks, TASKS_KEY } from './api.js';

const POLL_MS = 30_000;
const EMPTY: readonly PlantTaskItem[] = [];

/**
 * The plant day's tasks (with any still open from before), read again every 30 s; empty until they arrive. The day is
 * the plant's, from `/state`'s clock in `/config`'s time zone.
 */
export function useTodayTasks(enabled = true): readonly PlantTaskItem[] {
  const state = useQuery({ queryKey: ['state'], queryFn: getState });
  const config = useQuery({ queryKey: ['config'], queryFn: getConfig });
  const now = state.data ? new Date(state.data.now) : new Date();
  const today = plantToday(config.data?.timeZone ?? 'UTC', now);
  const tasks = useQuery({
    queryKey: [...TASKS_KEY, today, today],
    queryFn: () => listTasks(today, today),
    // The plant's day needs both its clock and its time zone: never the device's date.
    enabled: enabled && config.data !== undefined && state.data !== undefined,
    retry: false,
    refetchInterval: POLL_MS,
  });
  return tasks.data?.items ?? EMPTY;
}

/** Days after today the Open list looks for a task raised ahead of its day (the list reads at most three months). */
const AHEAD_DAYS = 91;

/**
 * Today's tasks, plus any task already raised for a later day (a one-off is raised the moment it is saved, whatever
 * its day). Open's Work card lists every open task ticket, so without these a task saved for tomorrow showed there
 * with no place and no "Assigned to" while the Plant tasks page named both (1 Jan polish). The second read runs only
 * while such a ticket is open and unmatched.
 */
export function useOpenTaskItems(
  live: { open: readonly { id: string; raisedChannel?: string | null }[] } | undefined,
): readonly PlantTaskItem[] {
  const open = live?.open;
  const today = useTodayTasks();
  const state = useQuery({ queryKey: ['state'], queryFn: getState });
  const config = useQuery({ queryKey: ['config'], queryFn: getConfig });
  const day = plantToday(
    config.data?.timeZone ?? 'UTC',
    state.data ? new Date(state.data.now) : new Date(),
  );
  const known = new Set(today.map((i) => i.ticketId));
  const missing = (open ?? []).some((t) => t.raisedChannel === TASK_CHANNEL && !known.has(t.id));
  const from = addDays(day, 1);
  const to = addDays(day, AHEAD_DAYS);
  const ahead = useQuery({
    queryKey: [...TASKS_KEY, from, to],
    queryFn: () => listTasks(from, to),
    enabled: missing && config.data !== undefined && state.data !== undefined,
    retry: false,
    staleTime: POLL_MS,
  });
  if (!missing || !ahead.data) return today;
  return [...today, ...ahead.data.items.filter((i) => i.ticketId && !known.has(i.ticketId))];
}
