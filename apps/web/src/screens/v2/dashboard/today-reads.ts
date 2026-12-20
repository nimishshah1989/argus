import { useQuery } from '@tanstack/react-query';
import { createElement } from 'react';
import { useLocation } from 'react-router-dom';
import type { PmOccurrenceListReply, ResponseRepairReply } from '@uptimo/shared';
import { getMe } from '../../../api.js';
import { yearsFrom } from '../../../analytics-figures.js';
import { http } from '../../../data/index.js';
import { YearsChoice } from '../live-frame.js';
import { LIST_KEY, listPmDates } from '../pm-dates/api.js';
import type { TodayReads } from './View.js';

/**
 * Today's two reads beyond the figures (Bhaven's review rows 5 and 10): the response and repair averages for the years
 * picked, and the planned PM dates for the upcoming count. Each is its own query, so a failure blanks only its card.
 */

export function useResponseRepair() {
  const years = yearsFrom(useLocation().search);
  const query = years === null ? '' : `?years=${encodeURIComponent(years)}`;
  return useQuery({
    queryKey: ['response-repair', years],
    queryFn: () => http<ResponseRepairReply>(`/api/v1/analytics/response-repair${query}`),
  });
}

/** Plant days as `YYYY-MM-DD` compare as text. */
const addDays = (day: string, n: number) =>
  new Date(Date.parse(`${day}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);

/** States that are still ahead: not done, missed or cancelled. */
const AHEAD = new Set(['proposed', 'notified', 'confirmed', 'locked']);

/** The PM dates still to do from today to the end of the plant's notice period. Pure. */
export function upcomingPm(reply: PmOccurrenceListReply): { count: number; days: number } {
  const last = addDays(reply.today, reply.noticeDays);
  const count = reply.items.filter(
    (item) => AHEAD.has(item.state) && item.plannedOn >= reply.today && item.plannedOn <= last,
  ).length;
  return { count, days: reply.noticeDays };
}

/** The upcoming PM count: undefined for a login that may not read PM dates, null while it loads or if it failed. */
function useUpcomingPm(): { count: number; days: number } | null | undefined {
  const me = useQuery({ queryKey: ['me'], queryFn: getMe }).data?.user;
  const allowed = me?.grants?.includes('pm.view') ?? false;
  const data = useQuery({
    queryKey: LIST_KEY,
    queryFn: listPmDates,
    enabled: allowed,
    retry: false,
  }).data;
  if (!allowed) return undefined;
  return data ? upcomingPm(data) : null;
}

/** Everything Today reads beside its figures. */
export function useTodayReads(): TodayReads {
  const response = useResponseRepair();
  return {
    pm: useUpcomingPm(),
    years: createElement(YearsChoice, { screen: 'dashboard' }),
    response: { reply: response.data, failed: response.isError },
  };
}
