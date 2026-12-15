import type { ScreenEntry } from '../data.js';
import type { DashboardsModel } from './model.js';

declare module '../data.js' {
  interface Screens {
    /** The dashboards the login may open, with what their cards read (ADR 0120). */
    dashboards: { params: Record<string, never>; model: DashboardsModel };
  }
}

export const screen: ScreenEntry<'dashboards'> = {
  key: 'dashboards',
  provider: async (_, { client }) => {
    const { loadDashboards } = await import('./live.js');
    return loadDashboards(client);
  },
};
