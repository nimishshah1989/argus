import type { MessageKey } from '@uptimo/shared/i18n';
import { ACTION_CENTER_PATH, CHECKLIST_PATH, DASHBOARDS_PATH } from '../../analytics/groups.js';

/** The register as it was before the review, breakdowns first (Bhaven's review row 25): `show=breakdowns`. */
export const REGISTER_BREAKDOWNS_PATH = '/analytics/machines?screen=registers&show=breakdowns';

/**
 * Park for later (Bhaven's 19 Dec review): every part taken off the main screens, kept as it was, with where it came
 * from and the way to open it. Nothing parked is deleted; when a part gets a new home its entry leaves this list.
 */
export interface ParkedItem {
  id: string;
  /** The review row that parked it. */
  row: number;
  name: MessageKey;
  sub: MessageKey;
  from: MessageKey;
  /** Where it still opens; none for a control that never opened anything. */
  to?: string;
}

export const PARKED: readonly ParkedItem[] = [
  {
    id: 'nudges',
    row: 3,
    name: 'review.park.item.nudges',
    sub: 'review.park.item.nudges.sub',
    from: 'review.park.place.todayTabs',
    to: ACTION_CENTER_PATH,
  },
  {
    id: 'owners',
    row: 3,
    name: 'review.park.item.owners',
    sub: 'review.park.item.owners.sub',
    from: 'review.park.place.todayTabs',
    to: '/analytics/today?screen=team-focus',
  },
  {
    id: 'dashboards',
    row: 3,
    name: 'review.park.item.dashboards',
    sub: 'review.park.item.dashboards.sub',
    from: 'review.park.place.todayTabs',
    to: DASHBOARDS_PATH,
  },
  {
    id: 'emergencies',
    row: 3,
    name: 'review.park.item.emergencies',
    sub: 'review.park.item.emergencies.sub',
    from: 'review.park.place.todayTabs',
    to: '/analytics/emergencies',
  },
  {
    id: 'bell',
    row: 22,
    name: 'review.park.item.bell',
    sub: 'review.park.item.bell.sub',
    from: 'review.park.place.topBar',
  },
  {
    id: 'checklist',
    row: 26,
    name: 'review.park.item.checklist',
    sub: 'review.park.item.checklist.sub',
    from: 'review.park.place.topBar',
    to: CHECKLIST_PATH,
  },
  {
    id: 'register-breakdowns',
    row: 25,
    name: 'review.park.item.registerBreakdowns',
    sub: 'review.park.item.registerBreakdowns.sub',
    from: 'review.park.place.register',
    to: REGISTER_BREAKDOWNS_PATH,
  },
  // OEM and Risk next (row 37) have a home again: the Breakdown explorer's second row (rows 59, 64, 65).
  {
    id: 'explorer-shift',
    row: 59,
    name: 'review.park.item.explorerShift',
    sub: 'review.park.item.explorerShift.sub',
    from: 'review.park.place.explorer',
    to: '/analytics/breakdowns?screen=shift-kpis',
  },
  {
    id: 'ticket-sla',
    row: 55,
    name: 'review.park.item.ticketSla',
    sub: 'review.park.item.ticketSla.sub',
    from: 'review.park.place.deskTicket',
    to: '/desk',
  },
  {
    id: 'log-pulse',
    row: 52,
    name: 'review.park.item.logPulse',
    sub: 'review.park.item.logPulse.sub',
    from: 'review.park.place.breakdownLog',
  },
  {
    id: 'machine-tasks',
    row: 43,
    name: 'review.park.item.machineTasks',
    sub: 'review.park.item.machineTasks.sub',
    from: 'review.park.place.machinePage',
    to: '/analytics/machines?screen=registers',
  },
  {
    id: 'machine-reliability',
    row: 46,
    name: 'review.park.item.machineReliability',
    sub: 'review.park.item.machineReliability.sub',
    from: 'review.park.place.machinePage',
    to: '/analytics/machines?screen=registers',
  },
  // Row 88 (22 Dec): off the browser Live board; the wall TV view still shows both.
  {
    id: 'live-ages-day',
    row: 88,
    name: 'review.park.item.liveAgesDay',
    sub: 'review.park.item.liveAgesDay.sub',
    from: 'review.park.place.liveBoard',
    to: '/desk/board?kiosk=1',
  },
];
