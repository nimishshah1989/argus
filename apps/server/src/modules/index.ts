import type { ModuleDefinition } from '../kernel/index.js';
import { accountabilityModule } from './accountability/index.js';
import { aiModule } from './ai/index.js';
import { analyticsModule } from './analytics/index.js';
import { conversationModule } from './conversation/index.js';
import { dashboardsModule } from './dashboards/index.js';
import { feedbackModule } from './feedback/index.js';
import { filesModule } from './files/index.js';
import { identityModule } from './identity/index.js';
import { importsModule } from './imports/index.js';
import { notificationsModule } from './notifications/index.js';
import { opsModule } from './ops/index.js';
import { peopleModule } from './people/index.js';
import { plantModule } from './plant/index.js';
import { pmCalendarFor, pmModule, setRosterAvailability } from './pm/index.js';
import { reportsModule } from './reports/index.js';
import { safetyModule } from './safety/index.js';
import { searchModule } from './search/index.js';
import { sparesModule } from './spares/index.js';
import { rosterAvailability, rosterModule } from './roster/index.js';
import { setPmCalendar, ticketsModule } from './tickets/index.js';

// PM assignment asks the planner who is rostered (ADR 0095); this is the one place the two modules meet.
setRosterAvailability(rosterAvailability);
// The move of an open PM job asks the pm module's calendar whether its day is full (ADR 0148).
setPmCalendar(pmCalendarFor);

export const modules: readonly ModuleDefinition[] = [
  opsModule,
  identityModule,
  plantModule,
  peopleModule,
  filesModule,
  notificationsModule,
  ticketsModule,
  pmModule,
  accountabilityModule,
  reportsModule,
  importsModule,
  aiModule,
  analyticsModule,
  searchModule,
  dashboardsModule,
  conversationModule,
  sparesModule,
  rosterModule,
  safetyModule,
  feedbackModule,
];
