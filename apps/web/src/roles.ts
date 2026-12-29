import { isSetupOnly } from '@uptimo/domain';
import { holds } from './data/index.js';

/**
 * Who may work at the desk (DOMAIN §3, B4): the technician and above. The floor is everyone's;
 * the desk screen itself still checks each view with `mayOpen` (Mine is not for the plant head).
 */
export const DESK_ROLES = ['technician', 'supervisor', 'head', 'plant_head', 'admin'] as const;

/** The one rule for "may this role open the desk?": the account sheet's Desk entry and the landing agree. */
export function mayOpenDesk(role: string): boolean {
  return (DESK_ROLES as readonly string[]).includes(role);
}

/**
 * Where a role's home is (MILESTONES row 38): each home opens on what needs that person now. The operator
 * opens My complaints, the maintenance head and plant head the analytics Today dashboard, the board login the floor,
 * and everyone else who works at the Desk opens Mine (Bhaven's review row 78: the Desk opens on Mine).
 */
export type LandingPath = '/analytics/today' | '/desk' | '/desk/mine' | '/floor' | '/floor/mine';

const HOME: Readonly<Record<string, LandingPath>> = {
  operator: '/floor/mine',
  technician: '/desk/mine',
  supervisor: '/desk/mine',
  head: '/analytics/today',
  plant_head: '/analytics/today',
  admin: '/desk/mine',
  board: '/floor',
};

/** Where a "Setup only" login opens (ADR 0365): the setup sheet, on its first tab. */
export const SETUP_ONLY_HOME = '/settings/setup?sheet=segments';

/** Where this login lands: a "Setup only" login on the setup sheet, everyone else on their role's home. */
export function homeOf(user: { role: string; grants?: readonly string[] | null }): string {
  return isSetupOnly(user.grants) ? SETUP_ONLY_HOME : landingPath(user.role);
}

/** Where a sign-in lands. Every known role is named; an unknown role keeps the old fallback. */
export function landingPath(role: string): LandingPath {
  return HOME[role] ?? (mayOpenDesk(role) ? '/desk' : '/floor');
}

/** The server's own rule on what this login holds (ADR 0130): the desk menu and the analytics shell share it. */
export const readsAnalytics = (role: string): boolean => holds(role, 'analytics.view');
