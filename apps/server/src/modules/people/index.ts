import { defineModule } from '../../kernel/index.js';
import { registerPeopleRoutes } from './routes.js';

export const peopleModule = defineModule({ name: 'people', register: registerPeopleRoutes });
export { createPerson, patchPerson } from './service.js';
export type { Actor, Outcome } from './outcome.js';
