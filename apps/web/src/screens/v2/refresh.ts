import { useEffect, useRef } from 'react';
import { QueryObserver, useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query';
import { useLocation } from 'react-router-dom';
import {
  analyticsFiguresMetaQuery,
  analyticsFiguresQuery,
  yearsFrom,
} from '../../analytics-figures.js';
import { watchFiguresVersion } from '../../figures-version.js';
import { getMe } from '../../api.js';
import { readsAnalytics } from '../../roles.js';
import type { LoadState } from '../../ui/v2/screen-states.js';

/**
 * Calls `onNewFigures` each time the engine's figures are refetched with a newer copy. A v1 screen read the figures with
 * `useQuery`, so the app's 30-second refetch kept it current; a v2 model is built from the reply once, so it is built
 * again whenever this says the reply changed. Returns the way to stop watching.
 */
export function watchFigures(
  client: QueryClient,
  onNewFigures: () => void,
  query: {
    queryKey: readonly unknown[];
    queryFn: (context: { queryKey: readonly unknown[] }) => Promise<unknown>;
  } = analyticsFiguresQuery,
): () => void {
  const { queryKey, queryFn } = query;
  const observer = new QueryObserver(client, { queryKey, queryFn });
  let seen = client.getQueryState(queryKey)?.dataUpdatedAt ?? 0;
  return observer.subscribe(({ dataUpdatedAt }) => {
    if (dataUpdatedAt === seen) return;
    const first = seen === 0;
    seen = dataUpdatedAt;
    if (!first) onNewFigures();
  });
}

/**
 * A screen built from the engine's figures stays as current as v1 was: it is asked to load again when they refresh.
 * It watches the figures for the years the address asks for, so a new choice watches its own copy (ADR 0063), and
 * the server's kept-run version, so a change shows in seconds.
 */
export function useRefreshOnFigures(reload: () => void): void {
  const client = useQueryClient();
  const latest = useRef(reload);
  latest.current = reload;
  const years = yearsFrom(useLocation().search);
  const role = useQuery({ queryKey: ['me'], queryFn: getMe }).data?.user.role;
  // A login refused the figures (a technician on a machine's page) watches none: each watch would be refused.
  const reads = role === undefined || readsAnalytics(role);
  // It watches the figures' small part (ADR 0262): it is refetched with the rest, so it moves as they do, and a screen
  // that never reads the light part (the Breakdown log) does not download it just to be watched.
  useEffect(
    () =>
      reads ? watchFigures(client, () => latest.current(), analyticsFiguresMetaQuery) : undefined,
    [client, years, reads],
  );
  // A new kept run on the server refetches the figures now; the watch above then reloads the screen.
  useEffect(
    () =>
      reads
        ? watchFiguresVersion(client, years, () => {
            void client.invalidateQueries({ queryKey: ['analytics-figures'] });
          })
        : undefined,
    [client, years, reads],
  );
}

/**
 * The model a screen draws. While a refresh loads, or when a refresh fails after a good load (the app's 30-second
 * refetch met a server error or a lost connection), the screen keeps the last good model, as v1 kept its data; the
 * error and offline states are for a first load only. An empty or refused answer replaces the model: that is news.
 */
export function modelToShow<M>(
  loaded: { state: LoadState; model?: M },
  lastGood: M | undefined,
): M | undefined {
  if (loaded.model !== undefined) return loaded.model;
  const keep = loaded.state === 'loading' || loaded.state === 'error' || loaded.state === 'offline';
  return keep ? lastGood : undefined;
}
