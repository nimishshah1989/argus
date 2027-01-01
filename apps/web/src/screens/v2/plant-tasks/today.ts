import { useQuery } from '@tanstack/react-query';
import type { PlantTaskItem } from '@uptimo/shared';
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
