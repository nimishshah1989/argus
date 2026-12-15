import { contributeTicketListener, defineModule } from '../../kernel/index.js';
import { registerFileRoutes } from './file-routes.js';
import { setChatBoss } from './push.js';
import { registerConversationRoutes } from './routes.js';
import { registerStreamRoutes } from './stream-routes.js';
import { ticketLinesListener } from './ticket-lines.js';

/** Rooms and direct chats (ADR 0125/0126), with photos and documents; chat on tickets and machines comes next. */
export const conversationModule = defineModule({
  name: 'conversation',
  register: (app, config) => {
    setChatBoss(() => config.jobBoss ?? null);
    contributeTicketListener('conversation', ticketLinesListener);
    registerConversationRoutes(app, config.pool);
    registerFileRoutes(app, config.pool);
    registerStreamRoutes(app, config.pool);
  },
});
