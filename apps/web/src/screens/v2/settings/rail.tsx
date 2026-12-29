import { useQuery } from '@tanstack/react-query';
import { getMe } from '../../../api.js';
import { holds } from '../../../data/index.js';
import { useWide } from '../../../patterns/wide.js';
import { readsAnalytics } from '../../../roles.js';
import type { NavItem } from '../../../ui/v2/shell.js';
import { canSetUpCompany } from '../../settings/jobs-access.js';
import { canSeeJobs, useFailedCount } from './jobs.js';
import { SettingsRail, type MenuRights } from './menu.js';
import { settingsAccess } from './model.js';
import { PLANT_PAGES, type PlantPage } from './pages.js';
import './settings.css';

/* The Settings menu in the app menu's place, for Settings itself and for the pages it lists that live elsewhere
   (Severity and SLA, Emergencies). Kept out of View.tsx so those pages do not load every Settings page. */

/** The rights `linksOf` reads, from the login's role. */
export const rightsOf = (role: string | undefined): MenuRights => ({
  sla: holds(role, 'settings.sla'),
  emergencies: holds(role, 'emergency.close'),
  checklist: role !== undefined && readsAnalytics(role),
});

/** Each page is listed for who holds its right (ADR 0130); Jobs also keeps its own rule (never support staff). */
export const visiblePages = (user: Parameters<typeof canSeeJobs>[0]) =>
  PLANT_PAGES.filter(
    (p) =>
      holds(user?.role, p.needs) &&
      (!p.needsJobsAccess || canSeeJobs(user)) &&
      (!p.needsPeopleAccess || canSetUpCompany(user)),
  );

/** The Settings menu in the rail's place: the pages this login may open, and the Desk link from the app menu. */
export function railOf(
  user: Parameters<typeof canSeeJobs>[0] | undefined,
  nav: NavItem[],
  rows: { failed: number; page: PlantPage; phone: boolean },
) {
  if (!user) return undefined;
  const desk = nav.find((item) => item.end);
  return (
    <SettingsRail pages={visiblePages(user)} rights={rightsOf(user.role)} desk={desk} {...rows} />
  );
}

/** The Settings menu for a page listed in it that lives elsewhere (Severity and SLA): nothing for a login without it. */
export function useSettingsRail(nav: NavItem[]) {
  const wide = useWide();
  const user = useQuery({ queryKey: ['me'], queryFn: getMe }).data?.user;
  const failed = useFailedCount(user);
  const allowed = settingsAccess(user?.role) === 'allowed';
  return railOf(allowed ? user : undefined, nav, { failed, page: 'home', phone: !wide });
}
