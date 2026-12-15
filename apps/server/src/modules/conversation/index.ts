import { defineModule } from '../../kernel/index.js';
import { registerConversationRoutes } from './routes.js';

/** Rooms and direct chats (ADR 0125); chat on tickets and machines arrives with the next step of the module. */
export const conversationModule = defineModule({
  name: 'conversation',
  register: (app, config) => registerConversationRoutes(app, config.pool),
});
