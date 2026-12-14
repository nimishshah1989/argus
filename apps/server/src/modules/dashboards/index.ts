import { defineModule } from '../../kernel/index.js';
import { registerDashboardRoutes } from './routes.js';

/** Dashboards people build from the widget catalogue (ADR 0120, ADR 0121). */
export const dashboardsModule = defineModule({
  name: 'dashboards',
  register: (app, config) => registerDashboardRoutes(app, config.pool),
});
