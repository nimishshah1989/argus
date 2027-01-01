import { defineModule, type AppConfig } from '../../kernel/index.js';
import type { FastifyInstance } from 'fastify';
import { registerTravelRoutes } from './routes.js';

/** Travel claims (ADR 0420): trips logged on the Desk, fixed rates per km, the month's claim, its PDF and Excel. */
export const travelModule = defineModule({
  name: 'travel',
  register: (app: FastifyInstance, config: AppConfig) => registerTravelRoutes(app, config),
});
