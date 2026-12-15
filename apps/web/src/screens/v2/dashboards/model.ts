import type { BoardToday, DashboardsReply } from '@uptimo/shared';
import type { FiguresReply } from '@uptimo/shared/analytics';
import type { Dashboard } from '@uptimo/shared';
import type { InsightBlock } from '../insights/block.js';

/**
 * What the dashboard screen is drawn from: the dashboards the login may open (each already cut by the server to the
 * cards its role may see) and what their cards read. A source the role may not read, or that could not be read, is
 * absent, and a card that needs it says so in its own frame: one failed read never takes the page with it.
 */
export type DashboardsModel = {
  reply: DashboardsReply;
  figures: FiguresReply | undefined;
  insights: Readonly<Record<string, InsightBlock>> | null;
  board: BoardToday | null;
};

/** A dashboard's key in the address (`?d=`): its id, or `role` for the role's own. */
export const keyOf = (dashboard: Dashboard): string =>
  dashboard.owner === 'role' ? 'role' : (dashboard.id ?? 'role');

/** Every dashboard the login may open, its own first. */
export function everyDashboard(reply: DashboardsReply): Dashboard[] {
  return [...reply.mine, ...(reply.roleDefault ? [reply.roleDefault] : []), ...reply.shared];
}

/**
 * The dashboard to show: the one the address names, else the one the person marked to open first, else the role's
 * own, else whatever there is. Null for a login with none (an operator).
 */
export function dashboardToShow(reply: DashboardsReply, asked: string | null): Dashboard | null {
  const all = everyDashboard(reply);
  return (
    all.find((each) => asked !== null && keyOf(each) === asked) ??
    reply.mine.find((each) => each.isDefault) ??
    reply.roleDefault ??
    all[0] ??
    null
  );
}
