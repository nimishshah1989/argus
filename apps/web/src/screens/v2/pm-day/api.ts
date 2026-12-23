import type { PmDayReply } from '@uptimo/shared/pm-day';
import { http } from '../../../data/index.js';
import { LIST_KEY } from '../pm-dates/api.js';

/** One day of planned PMs (ADR 0317). Its key sits under the PM dates' own, so whatever refreshes them refreshes it. */
export const pmDayKey = (day: string) => [...LIST_KEY, 'day', day] as const;

export const getPmDay = (day: string): Promise<PmDayReply> =>
  http(`/api/v1/pm/day?${new URLSearchParams({ day }).toString()}`);
