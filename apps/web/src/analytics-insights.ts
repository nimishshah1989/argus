import { useQuery } from '@tanstack/react-query';
import type { Insights } from '@uptimo/domain/insights';
import { yearsChoice } from '@uptimo/shared/analytics';
import { insightsReplySchema } from '@uptimo/shared/insights-reply';
import { yearsFrom } from './analytics-figures.js';
import { defineResource } from './data/index.js';

const analyticsInsights = defineResource<unknown>({
  key: 'analytics-insights',
  path: '/api/v1/analytics/insights',
});

/**
 * The first plant day the page's years ask for, as the insights route's `from` (it takes dates, not years): `2024` or
 * `2024-2026` reads from 1 January 2024; `all` and the default read every row, which is what no `from` means.
 */
export function insightsFrom(years: string | null): string | null {
  const choice = years === null ? null : yearsChoice(years);
  return choice === null || choice === 'all' ? null : `${choice.from}-01-01`;
}

/** The reply, checked at this boundary; the shape inside each insight is the domain's own (`@uptimo/domain/insights`). */
async function readInsights(from: string | null): Promise<Insights> {
  const raw =
    from === null ? await analyticsInsights.one() : await analyticsInsights.list({ from });
  return insightsReplySchema.parse(raw) as unknown as Insights;
}

/** The query for one start date; null is every row. */
export const analyticsInsightsQuery = (from: string | null) => ({
  queryKey: ['analytics-insights', from] as const,
  queryFn: () => readInsights(from),
});

/**
 * `GET /analytics/insights`: the thirteen insights and their inbox items, as of the plant's today, over the years the
 * page's address asks for (`?years=`, read as the figures read reads it). Same auth and fetch as the figures read.
 */
export const useAnalyticsInsights = () =>
  useQuery(analyticsInsightsQuery(insightsFrom(yearsFrom(globalThis.location?.search ?? ''))));
