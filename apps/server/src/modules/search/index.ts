import { defineModule } from '../../kernel/index.js';
import { registerSearchRoutes } from './routes.js';

export const searchModule = defineModule({
  name: 'search',
  register: (app, config) => registerSearchRoutes(app, config.pool),
});
