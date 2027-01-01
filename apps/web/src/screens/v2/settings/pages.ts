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
  | 'travel-rates'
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
  | 'travel.rates.menu'
  | 'audit.menu'
  | 'auditpack.menu'
  | 'jobs.menu'
  | 'lists.menu.lists'
  | 'lists.menu.glossary'
  | 'company.menu.company'
  | 'plant.menu.translations'
  | 'analytics.profile.menu'
  | 'faultCodes.learn.title';

/**
 * Settings' seven headings, in menu order, by what a person is trying to do (Nimish, 29 Dec): Company (`plant`),
 * Machines, PM, Breakdowns and alerts (`upkeep`), People, Words and lists, Records. The ids stay as they were so old
 * code and links keep reading them; the words are in `review.settings.group.<id>`.
 */
export const PLANT_GROUPS = [
  'plant',
  'machines',
  'pm',
  'upkeep',
  'people',
  'words',
  'records',
] as const;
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
  /** A tab's page that is reached from its entry's own page, not from a tab (People's logins, S81). */
  notTab?: true;
  /**
   * A tab of another page's menu entry (29 Dec menu): listed as a tab above that page, not as its own menu row. Its
   * address is unchanged, so old links still open it, with its entry marked in the menu.
   */
  tabOf?: Exclude<PlantPage, 'home'>;
  /** The menu row's words when the entry holds tabs and needs a wider name than its first page's. */
  entryKey?: EntryKey;
  /** The tab's words when they differ from the page's own name. */
  tabKey?: TabKey;
}

export type EntryKey =
  | 'settingsMenu.entry.company'
  | 'settingsMenu.entry.pm'
  | 'settingsMenu.entry.words'
  | 'settingsMenu.entry.people'
  | 'settingsMenu.entry.shifts'
  | 'settingsMenu.entry.audit';
export type TabKey =
  | 'settingsMenu.tab.details'
  | 'settingsMenu.tab.figures'
  | 'settingsMenu.tab.areas'
  | 'settingsMenu.tab.pmTypes'
  | 'settingsMenu.tab.ownWords'
  | 'settingsMenu.tab.learned'
  | 'settingsMenu.tab.access';

/**
 * Plant settings (D5): one list is the menu and the routes, so a new page is added in one place. `App.tsx` maps it
 * to `/settings/<page>`, the menu and the phone list read the same entries, and `registry.ts` draws each page.
 */
export const PLANT_PAGES: readonly PlantPageSpec[] = [
  // Company: getting started, the company itself, and the numbers its figures are worked out from.
  {
    page: 'setup',
    key: 'setup.menu',
    needsPeopleAccess: true,
    group: 'plant',
    // The admin, or a "Setup only" login (ADR 0365).
    needs: 'setup.fill',
  },
  {
    page: 'company',
    key: 'company.menu.company',
    group: 'plant',
    needs: 'settings.lists',
    entryKey: 'settingsMenu.entry.company',
    tabKey: 'settingsMenu.tab.details',
  },
  {
    page: 'analytics-profile',
    key: 'analytics.profile.menu',
    group: 'plant',
    needs: 'settings.lists',
    tabOf: 'company',
    tabKey: 'settingsMenu.tab.figures',
  },
  // Machines: the tree (areas and types are its top levels), and each machine's services.
  {
    page: 'machines',
    key: 'plant.menu.machines',
    group: 'machines',
    needs: 'settings.lists',
    // Its menu name and tab are its own name, so a translation of it reaches both (settings-translations.spec).
  },
  // S85 (ADR 0348): areas and types are the Machines tree now; areas and groups is its second tab
  {
    page: 'groups',
    key: 'plant.menu.groups',
    group: 'machines',
    needs: 'settings.lists',
    tabOf: 'machines',
    tabKey: 'settingsMenu.tab.areas',
  },
  { page: 'registers', key: 'plant.menu.registers', group: 'machines', needs: 'settings.lists' },
  // PM: which PMs each type gets, then the plans and dates they make.
  {
    page: 'pm-types',
    key: 'pmtypes.menu',
    group: 'pm',
    needs: 'pm.plan',
    entryKey: 'settingsMenu.entry.pm',
    tabKey: 'settingsMenu.tab.pmTypes',
  },
  {
    page: 'pm-plans',
    key: 'pm.menu.plans',
    group: 'pm',
    needs: 'settings.lists',
    tabOf: 'pm-types',
  },
  // Breakdowns and alerts: Severity and SLA (its own address, `linksOf`), who is called next, the part and fault words.
  { page: 'ladder', key: 'plant.menu.ladder', group: 'upkeep', needs: 'settings.sla' },
  {
    page: 'glossary',
    key: 'lists.menu.glossary',
    group: 'upkeep',
    needs: 'settings.lists',
    entryKey: 'settingsMenu.entry.words',
    tabKey: 'settingsMenu.tab.ownWords',
  },
  // ADR 0331: the words the part and fault reader learns, approved here.
  {
    page: 'fault-learning',
    key: 'faultCodes.learn.title',
    group: 'upkeep',
    needs: 'settings.lists',
    tabOf: 'glossary',
    tabKey: 'settingsMenu.tab.learned',
  },
  // People: who they are and what they may open, when they work and who is on call, and what needs a second person.
  {
    page: 'people',
    key: 'people.menu.people',
    group: 'people',
    needs: 'people.manage',
    entryKey: 'settingsMenu.entry.people',
  },
  // S81 (29 Dec): People holds levels and logins in one list; logins opens from it, "Who sees what" is its one tab
  {
    page: 'logins',
    key: 'people.menu.logins',
    group: 'people',
    needs: 'people.manage',
    tabOf: 'people',
    notTab: true,
  },
  {
    page: 'access',
    key: 'access.menu',
    group: 'people',
    needs: 'people.access_map',
    tabOf: 'people',
    tabKey: 'settingsMenu.tab.access',
  },
  {
    page: 'shifts',
    key: 'plant.menu.shifts',
    group: 'people',
    needs: 'settings.lists',
    entryKey: 'settingsMenu.entry.shifts',
  },
  {
    page: 'roster',
    key: 'plant.menu.roster',
    group: 'people',
    needs: 'settings.sla',
    tabOf: 'shifts',
  },
  // S87: the second-person switches
  { page: 'approvals', key: 'approvals.menu', group: 'people', needs: 'people.access_map' },
  // ADR 0420: what a trip is paid per km
  { page: 'travel-rates', key: 'travel.rates.menu', group: 'people', needs: 'travel.rates' },
  // Words and lists: what people pick from, and the Gujarati words for the app.
  { page: 'lists', key: 'lists.menu.lists', group: 'words', needs: 'settings.lists' },
  { page: 'translations', key: 'plant.menu.translations', group: 'words', needs: 'settings.lists' },
  // Records: what happened, for reading and for auditors.
  {
    page: 'audit',
    key: 'audit.menu',
    group: 'records',
    needs: 'audit.read',
    entryKey: 'settingsMenu.entry.audit',
  },
  {
    page: 'audit-pack',
    key: 'auditpack.menu',
    group: 'records',
    needs: 'audit.read',
    tabOf: 'audit',
  },
  {
    page: 'jobs',
    key: 'jobs.menu',
    needsJobsAccess: true,
    group: 'records',
    needs: 'settings.failed_jobs',
  },
];

/** Every right that opens a Settings page: holding one of them opens Settings, on the pages it covers. */
export const SETTINGS_RIGHTS: readonly Capability[] = [...new Set(PLANT_PAGES.map((p) => p.needs))];
