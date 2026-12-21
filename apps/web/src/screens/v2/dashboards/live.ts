import type { QueryClient } from '@tanstack/react-query';
import { ANALYTICS_ROLES, LIVE_ROLES } from '@uptimo/domain/widgets';
import { analyticsInsightsQuery, insightsFrom } from '../../../analytics-insights.js';
import { yearsFrom } from '../../../analytics-figures.js';
import { dashboardsQuery } from '../../../api-dashboards.js';
import { getBoardToday } from '../../../api.js';
import { catalogue, liveCodes, liveReply, read } from '../figures/live.js';
import { PAGE_INSIGHTS, blocksFor, type InsightPage } from '../insights/blocks.js';
import type { DashboardsModel } from './model.js';

/** The thirteen insights as blocks, by key, in the reader's language. */
async function insightBlocks(
  client: QueryClient | undefined,
): Promise<DashboardsModel['insights']> {
  const from = insightsFrom(yearsFrom(globalThis.location?.search ?? ''));
  const [reply, codeOf] = await Promise.all([
    read(client, analyticsInsightsQuery(from)),
    liveCodes(client),
  ]);
  return Object.fromEntries(
    (Object.keys(PAGE_INSIGHTS) as InsightPage[])
      .flatMap((page) => blocksFor(page, reply, codeOf, catalogue))
      .map((block) => [block.key, block]),
  );
}

/**
 * The dashboards and their sources, read by the login's role: figures and insights for a role that reads analytics,
 * the live board's day for a role that sees the board. Only the dashboards read itself can fail the page.
 */
export async function loadDashboards(client: QueryClient | undefined): Promise<DashboardsModel> {
  const reply = await read(client, dashboardsQuery);
  const analytics = ANALYTICS_ROLES.includes(reply.role);
  const [figures, insights, board] = await Promise.all([
    // A card may draw the data checklist, a heavy figure the light read leaves out (ADR 0262).
    analytics ? liveReply(client, ['data-checklist']).catch(() => undefined) : undefined,
    analytics ? insightBlocks(client).catch(() => null) : null,
    LIVE_ROLES.includes(reply.role)
      ? read(client, { queryKey: ['board', 'today'], queryFn: getBoardToday }).catch(() => null)
      : null,
  ]);
  return { reply, figures, insights, board };
}
