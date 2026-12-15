/**
 * The work-flow layer (ADR 0110): a person's day and the Work Flow month, read from the tickets, their history lines
 * and the work stretches the live app already records. A subpath of the domain package (`@uptimo/domain/workflow`),
 * as the insight layer is, so it adds nothing to the figure registry.
 */
export * from './types.js';
export {
  crewTickets,
  dayBounds,
  pauseWindows,
  personDay,
  type DayBlock,
  type DayBlockKind,
  type DayTotals,
  type PersonDay,
} from './day.js';
export type {
  FlowAnatomy,
  FlowDayView,
  FlowMetrics,
  FlowMonth,
  FlowNow,
  FlowPauseReason,
  FlowPersonDayCell,
  FlowPersonMonth,
  FlowRaised,
  FlowRaisedGroup,
  FlowSlowStart,
  FlowStat,
} from './month-types.js';
export { monthDates, workFlowMonth } from './month.js';
