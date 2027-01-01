import { defineModule } from '../../kernel/index.js';
import { registerPlannerRoutes } from './routes.js';

export {
  ROSTER_READ_MAX_DAYS,
  rosterAvailability,
  whoIsFree,
  whoIsOnMachine,
  plannedShifts,
  fullLeaveDays,
  setApprovedLeave,
  type ApprovedLeavePort,
  type PlannedShift,
  type OnMachine,
  type RosterAvailability,
} from './reads.js';

/**
 * The manpower planner (ADR 0100): positions, who stands where in each roster shift, saved plans with approval and
 * lock. The rules are `@uptimo/domain/roster`; this module stores the board and guards every change with them.
 */
export const rosterModule = defineModule({
  name: 'roster',
  register: (app, config) => registerPlannerRoutes(app, config.pool),
});
