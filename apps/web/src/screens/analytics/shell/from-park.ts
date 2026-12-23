import { CHECKLIST_PATH, DASHBOARDS_PATH } from '../groups.js';
import type { ShellTab } from './shell-data.js';

/** Who sees Park for later: the admin and the maintenance head; never a login shown to auditors or customers. */
export const PARK_ROLES: readonly string[] = ['admin', 'head'];

/** Who finds My dashboard in the profile menu: the roles that had it under Park for later (ADR 0320). */
export const keepsDashboard = (role: string | undefined): boolean =>
  role === undefined || PARK_ROLES.includes(role);

/**
 * The pages that left Park for later when it left the menu (Nimish, 23 Dec 2026; ADR 0320), as tabs of Today that draw
 * no tab: their addresses sit under Today. My dashboard opens from the profile menu; Emergencies and the Data checklist
 * from Settings, Records and system. My dashboard and the checklist stay with the roles that had them.
 */
export const FROM_PARK: readonly ShellTab[] = [
  // The cards a person chose to watch (ADR 0122).
  { to: DASHBOARDS_PATH, label: 'dsh.tab', hidden: true, roles: PARK_ROLES },
  // Every press of the red button (ADR 0185): for whoever may close one.
  {
    to: '/analytics/emergencies',
    label: 'ashell.tab.emergencies',
    needs: 'emergency.close',
    hidden: true,
  },
  // The records to fix (row 26): off the top bar, since auditors and customers see the main screens.
  { to: CHECKLIST_PATH, label: 'analytics.screen.data-checklist', hidden: true, roles: PARK_ROLES },
];
