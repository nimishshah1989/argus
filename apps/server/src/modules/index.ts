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
import {
  plannedPeopleOfTicket,
  planOfTicket,
  pmCalendarFor,
  pmModule,
  setRosterAvailability,
} from './pm/index.js';
import { reportsModule } from './reports/index.js';
import { safetyModule } from './safety/index.js';
import { floorModule } from './floor/index.js';
import { travelModule } from './travel/index.js';
import { searchModule } from './search/index.js';
import { sparesModule } from './spares/index.js';
import { rosterAvailability, rosterModule, setApprovedLeave } from './roster/index.js';
import { approvedLeaveBetween, leaveModule } from './leave/index.js';
import { setPmCalendar, setPmJobPlan, setPmPlannedPeople, ticketsModule } from './tickets/index.js';

// Approved leave makes a person away on the plan, in PM dates and for Floor Mode (ADR 0431).
setApprovedLeave(approvedLeaveBetween);
// PM assignment asks the planner who is rostered (ADR 0095); this is the one place the two modules meet.
setRosterAvailability(rosterAvailability);
// The move of an open PM job asks the pm module's calendar whether its day is full (ADR 0148).
setPmCalendar(pmCalendarFor);
// A PM job names the people put on its planned date (Bhaven's roles check, 23 Dec).
setPmPlannedPeople(plannedPeopleOfTicket);
// A PM job's checklist is its own PM type's, which its planned date knows (ADR 0278).
setPmJobPlan(planOfTicket);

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
  leaveModule,
  safetyModule,
  floorModule,
  travelModule,
  feedbackModule,
];
