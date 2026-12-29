import { defineModule, type AppConfig } from '../../kernel/index.js';
import type { FastifyInstance } from 'fastify';
import { registerPhoneRoutes } from './phone-routes.js';
import { registerFloorRoutes } from './routes.js';

export {
  FLOOR_WATCH_QUEUE,
  runFloorWatch,
  startFloorJobs,
  watchTenant,
  type FloorJobDeps,
} from './jobs.js';
export { gateCode, windowAt } from './codes.js';

/** Floor Mode (ADR 0340): linked phones and their log, the HR live page, alerts, Excel, rules and gate code screens. */
export const floorModule = defineModule({
  name: 'floor',
  register: (app: FastifyInstance, config: AppConfig) => {
    registerPhoneRoutes(app, config);
    registerFloorRoutes(app, config);
  },
});
