import type { Capability } from '@uptimo/domain';

export type PlantPage =
  | 'home'
  | 'setup'
  | 'machines'
  | 'groups'
  | 'shifts'
  | 'pm-plans'
  | 'registers'
  | 'roster'
  | 'ladder'
  | 'people'
  | 'logins'
  | 'access'
  | 'audit'
  | 'audit-pack'
  | 'jobs'
  | 'lists'
  | 'glossary'
  | 'company'
  | 'translations'
  | 'analytics-profile';
type Key =
  | 'setup.menu'
  | 'plant.menu.machines'
  | 'plant.menu.groups'
  | 'plant.menu.shifts'
  | 'pm.menu.plans'
  | 'plant.menu.registers'
  | 'plant.menu.roster'
  | 'plant.menu.ladder'
  | 'people.menu.people'
  | 'people.menu.logins'
  | 'access.menu'
  | 'audit.menu'
  | 'auditpack.menu'
  | 'jobs.menu'
  | 'lists.menu.lists'
  | 'lists.menu.glossary'
  | 'company.menu.company'
  | 'plant.menu.translations'
  | 'analytics.profile.menu';

export interface PlantPageSpec {
  page: Exclude<PlantPage, 'home'>;
  key: Key;
  /** Listed only for who may see failed jobs: the admin and the head on a personal login (the API's own rule). */
  needsJobsAccess?: boolean;
  /** Listed only for the admin on a personal login: the rule of the People cell (`canSettingsPeople`), which the API applies. */
  needsPeopleAccess?: boolean;
  /** The right the page's own routes ask for (ADR 0130): listed only for a login that holds it. */
  needs: Capability;
}

/**
 * Plant settings (D5): one list is the menu and the routes, so a new page is added in one place. `App.tsx` maps it
 * to `/settings/<page>`, the menu and the phone list read the same entries, and `registry.ts` draws each page.
 */
export const PLANT_PAGES: readonly PlantPageSpec[] = [
  { page: 'setup', key: 'setup.menu', needsPeopleAccess: true, needs: 'people.manage' },
  { page: 'machines', key: 'plant.menu.machines', needs: 'settings.lists' },
  { page: 'groups', key: 'plant.menu.groups', needs: 'settings.lists' },
  { page: 'shifts', key: 'plant.menu.shifts', needs: 'settings.lists' },
  { page: 'pm-plans', key: 'pm.menu.plans', needs: 'settings.lists' },
  { page: 'registers', key: 'plant.menu.registers', needs: 'settings.lists' },
  { page: 'roster', key: 'plant.menu.roster', needs: 'settings.sla' },
  { page: 'ladder', key: 'plant.menu.ladder', needs: 'settings.sla' },
  { page: 'people', key: 'people.menu.people', needs: 'people.manage' },
  { page: 'logins', key: 'people.menu.logins', needs: 'people.manage' },
  { page: 'access', key: 'access.menu', needs: 'people.access_map' },
  { page: 'audit', key: 'audit.menu', needs: 'audit.read' },
  { page: 'audit-pack', key: 'auditpack.menu', needs: 'audit.read' },
  { page: 'jobs', key: 'jobs.menu', needsJobsAccess: true, needs: 'settings.failed_jobs' },
  { page: 'lists', key: 'lists.menu.lists', needs: 'settings.lists' },
  { page: 'glossary', key: 'lists.menu.glossary', needs: 'settings.lists' },
  { page: 'company', key: 'company.menu.company', needs: 'settings.lists' },
  { page: 'analytics-profile', key: 'analytics.profile.menu', needs: 'settings.lists' },
  { page: 'translations', key: 'plant.menu.translations', needs: 'settings.lists' },
];

/** Every right that opens a Settings page: holding one of them opens Settings, on the pages it covers. */
export const SETTINGS_RIGHTS: readonly Capability[] = [...new Set(PLANT_PAGES.map((p) => p.needs))];
