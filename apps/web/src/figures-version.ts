import { QueryObserver, type QueryClient } from '@tanstack/react-query';
import { headerOf } from './data/index.js';

/**
 * `HEAD /analytics/figures?only=version`: the server's kept-run id (`none` when nothing is kept), or null when not
 * answered. `only=version` keeps the ask apart from the GET's own address (the server reads only `years`), so code that
 * handles every GET of the figures, such as a test double, never mistakes it for one.
 */
const askVersion = (years: string | null): Promise<string | null> =>
  headerOf(
    `/api/v1/analytics/figures?only=version${years === null ? '' : `&years=${encodeURIComponent(years)}`}`,
    'x-figures-version',
  );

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
 * refetch still runs. Known gap: a run kept between the screen's figures read and that first answer is taken as the
 * baseline, so that one change waits for the 30-second refetch. Returns the way to stop watching.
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
