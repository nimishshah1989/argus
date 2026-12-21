import { useEffect } from 'react';
import { useTicketPages, type Ticket, type TicketListQuery } from '../../api.js';
import { ticketTime } from './views.js';

/** `since` is rounded down to the hour, so the query key (and the cache) stays the same between renders. */
const SINCE_STEP_MS = 60 * 60 * 1000;

/**
 * Every ticket of a list, read page by page by cursor (the server never sends more than 200 at once).
 * With `since`, the server leaves out tickets closed or cancelled before the window (from the hour before it, so
 * the callers' own window filter still decides the edge; tickets still going always come), and the reading also
 * stops once a whole page is older than that time. On a plant with years of closed history the 30-day list is one or two pages, not all of it.
 */
export function useTicketWindow(query: TicketListQuery, since?: number) {
  const from =
    since === undefined
      ? {}
      : { since: new Date(Math.floor(since / SINCE_STEP_MS) * SINCE_STEP_MS).toISOString() };
  const pages = useTicketPages({ ...query, ...from, limit: 200 });
  const { hasNextPage, isFetchingNextPage, fetchNextPage } = pages;
  const last = pages.data?.pages.at(-1)?.items ?? [];
  const olderThanWindow =
    since !== undefined && last.length > 0 && last.every((ticket) => ticketTime(ticket) < since);
  useEffect(() => {
    if (hasNextPage && !isFetchingNextPage && !olderThanWindow) void fetchNextPage();
  }, [hasNextPage, isFetchingNextPage, olderThanWindow, fetchNextPage, pages.data?.pages.length]);
  const items: Ticket[] = pages.data?.pages.flatMap((page) => page.items) ?? [];
  const loading = pages.isLoading || (hasNextPage === true && !olderThanWindow);
  return { items, loading, error: pages.error };
}
