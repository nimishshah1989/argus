import { QueryObserver, type QueryClient } from '@tanstack/react-query';
import { getToken } from './data/index.js';

const FIGURES = '/api/v1/analytics/figures';

/**
 * `HEAD /analytics/figures`: the server's kept-run id in `x-figures-version` (`none` when nothing is kept), with no
 * body. Null when the ask failed or the server answered without the header (an older build): nothing is inferred.
 */
async function askVersion(years: string | null): Promise<string | null> {
  const token = getToken();
  const query = years === null ? '' : `?years=${encodeURIComponent(years)}`;
  const res = await fetch(`${FIGURES}${query}`, {
    method: 'HEAD',
    cache: 'no-store',
    headers: token ? { Authorization: `Bearer ${token}` } : {},
  });
  return res.ok ? res.headers.get('x-figures-version') : null;
}

/** How often an open screen asks whether the figures moved: a closed breakdown shows within this plus the recompute. */
export const FIGURES_VERSION_POLL_MS = 5_000;

/**
 * The version ask for one year choice: a header that changes when the server's kept run does. Its key is not under
 * `analytics-figures`, so invalidating the figures never refetches it.
 */
export const figuresVersionQuery = (years: string | null) => ({
  queryKey: ['analytics-figures-version', years] as const,
  queryFn: () => askVersion(years),
  refetchInterval: FIGURES_VERSION_POLL_MS,
  staleTime: FIGURES_VERSION_POLL_MS,
});

/**
 * Asks every few seconds which kept run the server holds and calls `onMove` when it changes, so a breakdown closed on
 * the floor reaches an open screen in seconds instead of at the next 30-second refetch of the whole figures (megabytes
 * on a plant with years of history). The first answer is only remembered; a failed ask changes nothing, the 30-second
 * refetch still runs. Returns the way to stop watching.
 */
export function watchFiguresVersion(
  client: QueryClient,
  years: string | null,
  onMove: () => void,
): () => void {
  const query = figuresVersionQuery(years);
  const observer = new QueryObserver(client, query);
  let seen = client.getQueryData<string | null>(query.queryKey) ?? undefined;
  return observer.subscribe(({ data }) => {
    if (data === undefined || data === null || data === seen) return;
    const first = seen === undefined;
    seen = data;
    if (!first) onMove();
  });
}
