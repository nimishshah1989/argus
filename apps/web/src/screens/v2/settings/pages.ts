import type { Capability } from '@uptimo/domain';

export type PlantPage =
  | 'home'
  | 'setup'
  | 'machines'
  | 'groups'
  | 'shifts'
  | 'pm-plans'
  | 'pm-types'
  | 'registers'
  | 'roster'
  | 'ladder'
  | 'people'
  | 'logins'
  | 'access'
  | 'approvals'
  | 'audit'
  | 'audit-pack'
  | 'jobs'
  | 'lists'
  | 'glossary'
  | 'company'
  | 'translations'
  | 'analytics-profile'
  | 'fault-learning';
type Key =
  | 'setup.menu'
  | 'plant.menu.machines'
  | 'plant.menu.groups'
  | 'plant.menu.shifts'
  | 'pm.menu.plans'
  | 'pmtypes.menu'
  | 'plant.menu.registers'
  | 'plant.menu.roster'
  | 'plant.menu.ladder'
  | 'people.menu.people'
  | 'people.menu.logins'
  | 'access.menu'
  | 'approvals.menu'
  | 'audit.menu'
  | 'auditpack.menu'
  | 'jobs.menu'
  | 'lists.menu.lists'
  | 'lists.menu.glossary'
  | 'company.menu.company'
  | 'plant.menu.translations'
  | 'analytics.profile.menu'
  | 'faultCodes.learn.title';

/** Settings' five headings, in menu order (Bhaven's review row 81). */
export const PLANT_GROUPS = ['plant', 'upkeep', 'people', 'words', 'records'] as const;
export type PlantGroup = (typeof PLANT_GROUPS)[number];

export interface PlantPageSpec {
  page: Exclude<PlantPage, 'home'>;
  key: Key;
  /** The heading it is listed under (row 81); the menu keeps this list's order inside each heading. */
  group: PlantGroup;
  /** Listed only for who may see failed jobs: the admin and the head on a personal login (the API's own rule). */
  needsJobsAccess?: boolean;
  /** Listed only for the admin on a personal login: the rule of the People cell (`canSettingsPeople`), which the API applies. */
  needsPeopleAccess?: boolean;
  /** The right the page's own routes ask for (ADR 0130): listed only for a login that holds it. */
  needs: Capability;
  /** Still a page with its own address, but not in the menu: reached from another page (S81 People). */
  inMenu?: false;
}

/**
 * Plant settings (D5): one list is the menu and the routes, so a new page is added in one place. `App.tsx` maps it
 * to `/settings/<page>`, the menu and the phone list read the same entries, and `registry.ts` draws each page.
 */
export const PLANT_PAGES: readonly PlantPageSpec[] = [
  {
    page: 'setup',
    key: 'setup.menu',
    needsPeopleAccess: true,
    group: 'plant',
    needs: 'people.manage',
  },
  { page: 'company', key: 'company.menu.company', group: 'plant', needs: 'settings.lists' },
  { page: 'machines', key: 'plant.menu.machines', group: 'plant', needs: 'settings.lists' },
  // S85 (ADR 0348): areas and types are the Machines tree now; this page stays reachable from the tree, not the menu
  {
    page: 'groups',
    key: 'plant.menu.groups',
    group: 'plant',
    needs: 'settings.lists',
    inMenu: false,
  },
  { page: 'shifts', key: 'plant.menu.shifts', group: 'plant', needs: 'settings.lists' },
  { page: 'pm-plans', key: 'pm.menu.plans', group: 'upkeep', needs: 'settings.lists' },
  { page: 'pm-types', key: 'pmtypes.menu', group: 'upkeep', needs: 'pm.plan' },
  { page: 'registers', key: 'plant.menu.registers', group: 'upkeep', needs: 'settings.lists' },
  { page: 'roster', key: 'plant.menu.roster', group: 'upkeep', needs: 'settings.sla' },
  { page: 'ladder', key: 'plant.menu.ladder', group: 'upkeep', needs: 'settings.sla' },
  { page: 'people', key: 'people.menu.people', group: 'people', needs: 'people.manage' },
  // S81 (29 Dec): People holds levels, logins and access; these two stay reachable from it, not from the menu
  {
    page: 'logins',
    key: 'people.menu.logins',
    group: 'people',
    needs: 'people.manage',
    inMenu: false,
  },
  {
    page: 'access',
    key: 'access.menu',
    group: 'people',
    needs: 'people.access_map',
    inMenu: false,
  },
  // S87: the second-person switches sit with the plant's records of who changed what
  { page: 'approvals', key: 'approvals.menu', group: 'records', needs: 'people.access_map' },
  { page: 'audit', key: 'audit.menu', group: 'records', needs: 'audit.read' },
  { page: 'audit-pack', key: 'auditpack.menu', group: 'records', needs: 'audit.read' },
  {
    page: 'jobs',
    key: 'jobs.menu',
    needsJobsAccess: true,
    group: 'records',
    needs: 'settings.failed_jobs',
  },
  { page: 'lists', key: 'lists.menu.lists', group: 'words', needs: 'settings.lists' },
  { page: 'glossary', key: 'lists.menu.glossary', group: 'words', needs: 'settings.lists' },
  {
    page: 'analytics-profile',
    key: 'analytics.profile.menu',
    group: 'words',
    needs: 'settings.lists',
  },
  { page: 'translations', key: 'plant.menu.translations', group: 'words', needs: 'settings.lists' },
  // ADR 0331: the words the part and fault reader learns, approved here.
  {
    page: 'fault-learning',
    key: 'faultCodes.learn.title',
    group: 'words',
    needs: 'settings.lists',
  },
];

/** Every right that opens a Settings page: holding one of them opens Settings, on the pages it covers. */
export const SETTINGS_RIGHTS: readonly Capability[] = [...new Set(PLANT_PAGES.map((p) => p.needs))];
