import type { MessageKey } from '@uptimo/shared/i18n';
import { ACTION_CENTER_PATH, CHECKLIST_PATH, DASHBOARDS_PATH } from '../../analytics/groups.js';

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
];
