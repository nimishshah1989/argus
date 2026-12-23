import { readsAnalytics } from '../../../roles.js';
import type { MessageKey } from '@uptimo/shared/i18n';
import {
  ACTION_CENTER_PATH,
  CHECKLIST_PATH,
  DASHBOARDS_PATH,
  SCREEN_LABELS,
  groupFor,
  type GroupId,
} from '../groups.js';
import { mayReadMoney } from '../../v2/figures/read.js';

/** Team Focus's route (`dashboard/banners.ts` holds the same string; the shell does not import a screen). */
const TEAM_FOCUS_PATH = '/analytics/today?screen=team-focus';

/**
 * The seven menu entries (ADR 0086, which replaces the five-question rail of ADR 0078) laid on the real analytics
 * routes. A section is one menu entry, named in the floor's own word (Today, Machines, Breakdowns, PM, Spares, Team,
 * Reports); the question it answers is the line above its pages. Its tabs are real routes, never a third level, and
 * every page under it shows that row and no other. An entry with no page yet is not
 * drawn. Every route of `groups.ts` sits under exactly one section (`shell-data.test.ts` fails when one does not), and
 * no route is renamed (decision 5).
 */
export type SectionId =
  'today' | 'machines' | 'problems' | 'pm' | 'spares' | 'people' | 'reports' | 'park' | 'guide';

export interface ShellTab {
  /** The real route, with the query that picks the screen when the group page has several. */
  to: string;
  label: MessageKey;
  /** Money screens: hidden from a login the engine withholds money from (the server's own rule). */
  money?: boolean;
  /** A capability the login must hold to see the tab (the plant's access map, ADR 0130); no grants known shows it. */
  needs?: string;
  /** The group whose own screens the search lists (a group page lists its screens here; a tab per screen needs none). */
  group?: GroupId;
  /** Other screens of the tab's route that are this tab too: the Breakdown explorer is one tab for four routes. */
  also?: readonly string[];
  /** The page's own name when the tab is named otherwise: the search still finds the page by it. */
  aka?: MessageKey;
  /** A page of the entry that draws no tab (Bhaven's review row 3): it still marks the entry and the search finds it. */
  hidden?: boolean;
  /**
   * The `to` of the tab whose second row this page sits in (the Breakdown explorer's items, Bhaven's review row 59):
   * it draws no tab in the entry's row, marks that tab, and draws in the row under it.
   */
  under?: string;
}

export interface ShellSection {
  id: SectionId;
  /** The menu word. */
  label: MessageKey;
  /** The question the entry's pages answer: the line above them, and the name of their tab row. */
  question?: MessageKey;
  tabs: ShellTab[];
  /** Lives in the header, not the rail: the Guide is the header's "?" (ADR 0072 decision 5). */
  header?: boolean;
  /** Only these roles see the entry (Park for later: the admin and the maintenance head, never a guest's login). */
  roles?: readonly string[];
}

/** Where Park for later opens (Bhaven's review, rows 3, 15, 22, 26 and the rest): everything taken off the main screens. */
export const PARK_PATH = '/analytics/park';

/** Who sees Park for later: the admin and the maintenance head; never a login shown to auditors or customers. */
const PARK_ROLES: readonly string[] = ['admin', 'head'];

/** The section a parked page marks: Park for later for whoever sees it, else Today, where the page came from. */
export const parkedUnder = (role: string | undefined): SectionId =>
  role === undefined || PARK_ROLES.includes(role) ? 'park' : 'today';

const BREAKDOWNS = '/analytics/breakdowns';
const MACHINES = '/analytics/machines';
const FORECAST = '/analytics/forecast-scorecard';
const EXPLORER = `${BREAKDOWNS}?screen=a3-mttr-mtbf`;
const screenTab = (path: string, screen: string, label?: MessageKey): ShellTab => ({
  to: `${path}?screen=${screen}`,
  label: label ?? SCREEN_LABELS[screen]!,
  ...(label ? { aka: SCREEN_LABELS[screen]! } : {}),
});

/** The Breakdown explorer's second row (Bhaven's review rows 59–65, 87): nine of the old tool's pages, in his order. */
const item = (tab: ShellTab): ShellTab => ({ ...tab, hidden: true, under: EXPLORER });
const EXPLORER_ITEMS: readonly ShellTab[] = [
  item(screenTab(BREAKDOWNS, 'a1-bd-pm', 'review.explorer.item.bdPm')),
  item(screenTab(BREAKDOWNS, 'a2-category-cell', 'review.explorer.item.category')),
  item({
    to: `${BREAKDOWNS}?screen=a2-category-cell&part=cell`,
    label: 'review.explorer.item.cell',
  }),
  item({ to: EXPLORER, label: 'review.explorer.item.mttr', aka: 'analytics.screen.a3-mttr-mtbf' }),
  item(screenTab(MACHINES, 'a8-age', 'review.explorer.item.age')),
  item({
    to: FORECAST,
    label: 'review.explorer.item.bottleneck',
    aka: 'analytics.screen.a9-bottleneck-forecast',
  }),
  item(screenTab(FORECAST, 'forecast-lab', 'review.explorer.item.forecast')),
  item({
    to: '/analytics/cost',
    label: 'review.explorer.item.money',
    money: true,
    aka: 'analytics.screen.money-matters',
  }),
  item(screenTab(MACHINES, 'oem-analytics', 'review.explorer.item.oem')),
];

/** ADR 0086: the seven entries in the floor's order; the tab names are ADR 0078's. */
export const SECTIONS: readonly ShellSection[] = [
  {
    id: 'today',
    label: 'ashell.section.today',
    question: 'ashell.question.now',
    // Bhaven's review row 3: no tab row on Today. The Action Center and Team Focus open from Today's cards (and stay
    // under Today by their routes); My dashboard and Emergencies wait on Park for later.
    tabs: [
      { to: '/analytics/today', label: 'ashell.tab.inbox', aka: 'analytics.screen.dashboard' },
      {
        to: ACTION_CENTER_PATH,
        label: 'ashell.tab.nudges',
        aka: 'analytics.screen.action-center',
        hidden: true,
      },
      {
        to: TEAM_FOCUS_PATH,
        label: 'ashell.tab.owners',
        aka: 'analytics.screen.team-focus',
        hidden: true,
      },
    ],
  },
  {
    id: 'machines',
    label: 'ashell.section.machines',
    // No question line: "Which machines hurt" spoke of breakdowns, and the register no longer does (Bhaven's review row 37).
    tabs: [
      // The register; one machine's page (`/analytics/machines/:id`) opens from it and marks it.
      {
        to: MACHINES,
        label: 'ashell.tab.machines',
        group: 'machines',
        aka: 'analytics.screen.registers',
      },
      // Capacity by size (ADR 0280): the fleet by the makers' specs, what each size lost, and a machine for a part.
      { to: '/analytics/capacity', label: 'capacity.tab' },
      screenTab(MACHINES, 'a7-footprint'),
      screenTab(MACHINES, 'a5-energy', 'ashell.tab.energy'),
      screenTab(MACHINES, 'cell-change-log', 'ashell.tab.cellMoves'),
      // The factory map (Bhaven's review row 38): the register's own view of every machine by location and cell.
      { to: `${MACHINES}?show=map`, label: 'ashell.tab.factoryMap' },
      // Age, OEM and Bottleneck (Risk next) moved into the Breakdown explorer's row (Bhaven's review rows 59, 63–65).
    ],
  },
  {
    id: 'problems',
    label: 'ashell.section.breakdowns',
    question: 'ashell.question.stop',
    tabs: [
      // The log first: the entry opens on the plant's own breakdown list, as its old tool did.
      { to: BREAKDOWNS, label: 'analytics.screen.breakdown-log', group: 'breakdowns' },
      // The Breakdown explorer opens where MTTR and MTBF is (wireframe S09). Its second row holds the old tool's
      // analytics pages in Bhaven's order (review rows 59–65); the shift page still marks the explorer itself.
      { to: EXPLORER, label: 'ashell.tab.explorer', also: ['shift-kpis'] },
      ...EXPLORER_ITEMS,
      screenTab(BREAKDOWNS, 'a10-problems', 'ashell.tab.problems'),
      screenTab(BREAKDOWNS, 'a6-why-why'),
      // Compare moved here from Machines, unchanged (Bhaven's review row 50); its place in the row waits for the
      // Breakdowns review. Its address stays, so links and bookmarks still open it.
      screenTab(MACHINES, 'compare', 'ashell.tab.compare'),
      // The Fix Finder moved into the Desk, built for a phone (Bhaven's review row 86, ADR 0202): `/desk/fix`.
    ],
  },
  {
    id: 'pm',
    label: 'ashell.section.pm',
    question: 'ashell.question.planned',
    tabs: [
      // The planned PM dates (ADR 0095) come first, so the PM entry opens on them (Nimish, 15 Dec 2026): production
      // agrees, maintenance locks and staffs them. The calendar is second; PM analytics (ADR 0315) third.
      { to: '/analytics/pm-dates', label: 'ashell.tab.pmDates', needs: 'pm.view' },
      { to: '/analytics/pm', label: 'ashell.tab.plannedWork', aka: 'pm.screen.calendar' },
      { to: '/analytics/pm-analytics', label: 'ashell.tab.pmAnalysis', needs: 'pm.view' },
    ],
  },
  // Spares (S72, ADR 0090): one page with its own tabs (stock, names, used, critical, SAP files), for `spares.view`.
  {
    id: 'spares',
    label: 'ashell.section.spares',
    question: 'ashell.question.spares',
    tabs: [{ to: '/spares', label: 'ashell.section.spares', needs: 'spares.view' }],
  },
  {
    id: 'people',
    label: 'ashell.section.team',
    question: 'ashell.question.team',
    // Team load stays a side card on Today (ADR 0078 decision 4).
    tabs: [
      screenTab(BREAKDOWNS, 'a4-manpower'),
      // The manpower planner (ADR 0100): who stands where in each shift, production and maintenance.
      { to: '/analytics/planner', label: 'ashell.tab.planner', needs: 'planner.view' },
      // The Work flow page and a person's day (ADR 0110): supervisors and above, as the server's canAnalytics.
      { to: '/analytics/work-flow', label: 'wflow.tab' },
    ],
  },
  {
    id: 'reports',
    label: 'ashell.section.reports',
    question: 'ashell.question.month',
    tabs: [
      {
        to: '/analytics/reports',
        label: 'ashell.tab.monthly',
        aka: 'analytics.screen.monthly-report',
      },
      {
        to: '/analytics/reports?screen=annual-report',
        label: 'ashell.tab.annual',
        aka: 'analytics.screen.annual-report',
      },
      // Money Matters and the Forecast Lab moved into the Breakdown explorer's row (Bhaven's review row 65).
    ],
  },
  // Bhaven's review: what came off the main screens, kept unchanged until each gets a new home. Nothing is deleted.
  {
    id: 'park',
    label: 'review.park.title',
    question: 'review.park.question',
    roles: PARK_ROLES,
    tabs: [
      { to: PARK_PATH, label: 'review.park.title' },
      // The cards a person chose to watch (ADR 0122).
      { to: DASHBOARDS_PATH, label: 'dsh.tab' },
      // Every press of the red button (ADR 0185): for whoever may close one.
      { to: '/analytics/emergencies', label: 'ashell.tab.emergencies', needs: 'emergency.close' },
      // The records to fix (row 26): off the top bar, since auditors and customers see the main screens.
      { to: CHECKLIST_PATH, label: 'analytics.screen.data-checklist' },
    ],
  },
  {
    id: 'guide',
    label: 'ashell.section.guide',
    header: true,
    tabs: [{ to: '/analytics/guide', label: 'ashell.section.guide' }],
  },
];

/**
 * Which sections a login sees, by the app's own permission checks: supervisor, head, plant head and admin read
 * the figures; only the last three read money. Any other login (the floor, the board) gets the Guide alone.
 * While the role is still loading everything shows, and the server refuses what it must.
 */
export function sectionsFor(
  role: string | undefined,
  grants?: readonly string[] | null,
): ShellSection[] {
  if (role !== undefined && !readsAnalytics(role))
    return SECTIONS.filter((section) => section.id === 'guide').map((section) => ({ ...section }));
  const money = role === undefined || mayReadMoney(role);
  return SECTIONS.filter(
    (section) => !section.roles || role === undefined || section.roles.includes(role),
  )
    .map((section) => ({
      ...section,
      tabs: section.tabs.filter(
        (tab) => (money || !tab.money) && (!tab.needs || !grants || grants.includes(tab.needs)),
      ),
    }))
    .filter((section) => section.tabs.length > 0);
}

/** Where a section's menu entry goes: its first tab that is a page of its own (none points elsewhere today), else its first tab. */
export function entryOf(section: ShellSection): string {
  const own = section.tabs.find((tab) => {
    const [path = '', query = ''] = tab.to.split('?');
    return locate(path, query)?.section.id === section.id;
  });
  return (own ?? section.tabs[0])?.to ?? '/analytics';
}

/**
 * How well a tab fits a page: 0 no, 1 a page under the tab's route, 2 the route, 3 a screen in `also`, and 2 plus the
 * number of query parts when the route and every part of its query match.
 */
function fit(tab: ShellTab, pathname: string, search: URLSearchParams): number {
  const [path = '', raw = ''] = tab.to.split('?');
  if (pathname !== path) return pathname.startsWith(`${path}/`) ? 1 : 0;
  const query = new URLSearchParams(raw);
  if (tab.also?.includes(search.get('screen') ?? '')) return 3;
  for (const [key, value] of query) if (search.get(key) !== value) return 0;
  // Each matching query part fits closer: an explorer item's `part` wins over the tab that only names its screen.
  return 2 + query.size;
}

/** The section and tab a page belongs to; null for a path the map does not know. */
export function locate(
  pathname: string,
  search: string,
): { section: ShellSection; tab: ShellTab } | null {
  const params = new URLSearchParams(search);
  let best: { section: ShellSection; tab: ShellTab; score: number } | null = null;
  for (const section of SECTIONS)
    for (const tab of section.tabs) {
      const score = fit(tab, pathname, params);
      if (score > (best?.score ?? 0)) best = { section, tab, score };
    }
  return best;
}

/**
 * The section and tab to mark for a page, among the sections this login has. A page the login may not open (a
 * supervisor on the Money URL) is marked as nothing and the frame shows the first section it has instead.
 */
export function place(
  sections: readonly ShellSection[],
  pathname: string,
  search: string,
): { section: ShellSection; tab: ShellTab | null; sub: ShellTab | null } {
  const found = locate(pathname, search);
  const section = sections.find((s) => s.id === found?.section.id);
  const own = found && section ? ownTab(section, found.tab) : undefined;
  if (!section || !own) return { section: sections[0] ?? SECTIONS[0]!, tab: null, sub: null };
  // An item of a second row marks the tab it sits under; the tab's own page is its item of the same address.
  const tab = own.under ? section.tabs.find((t) => t.to === own.under && !t.under) : own;
  return tab
    ? { section, tab, sub: subOf(section, own, search) }
    : { section: sections[0] ?? SECTIONS[0]!, tab: null, sub: null };
}

/** The section's own copy of the tab the map found (the login's sections may drop or reorder tabs). */
function ownTab(section: ShellSection, found: ShellTab): ShellTab | undefined {
  return section.tabs.find((t) => t.to === found.to && t.under === found.under);
}

/** The second-row item to press: the item itself, none on a page the tab only folds in (`also`), else the tab's own. */
function subOf(section: ShellSection, own: ShellTab, search: string): ShellTab | null {
  if (own.under) return own;
  if (own.also?.includes(new URLSearchParams(search).get('screen') ?? '')) return null;
  return section.tabs.find((t) => t.under === own.to && t.to === own.to) ?? null;
}

export interface SearchEntry {
  to: string;
  name: MessageKey;
  /** The section the entry sits in, or null when the entry is the section itself. */
  section: MessageKey | null;
}

/**
 * Sections first, then their tabs, then the screens inside a group page, each hinted with the question its page sits
 * under (so the explorer's folded routes say "Why machines stop"). A screen already listed under the same name and
 * route is not listed twice. A login that reads the figures can also find the Data checklist, which lives in the
 * header (ADR 0072 decision 5).
 */
export function searchEntries(sections: readonly ShellSection[]): SearchEntry[] {
  const out: SearchEntry[] = [];
  const seen = new Set<string>();
  const entries = [
    ...sections.flatMap(sectionEntries),
    ...sections.flatMap((section) => section.tabs.flatMap((tab) => screenEntries(sections, tab))),
  ];
  for (const entry of entries) {
    const id = `${entry.to} ${entry.name}`;
    if (!seen.has(id)) out.push(entry);
    seen.add(id);
  }
  return out;
}

/**
 * A section, then each tab under its name and under the page's own name. An entry with one page lists that page by
 * its own name only (its tab name is the entry itself), so "PM calendar" is still found under PM.
 */
function sectionEntries(section: ShellSection): SearchEntry[] {
  const head: SearchEntry = { to: entryOf(section), name: section.label, section: null };
  const row = section.tabs.length > 1;
  return [
    head,
    ...section.tabs.flatMap((tab) =>
      [...(row ? [tab.label] : []), ...(tab.aka ? [tab.aka] : [])].map((name) => ({
        to: tab.to,
        name,
        section: section.label,
      })),
    ),
  ];
}

/** The screens inside a group page's tab, each under the question the map places it in. */
function screenEntries(sections: readonly ShellSection[], tab: ShellTab): SearchEntry[] {
  const screens = tab.group ? (groupFor(tab.group)?.screens ?? []) : [];
  return screens
    .filter((screen) => screen !== 'machine-page')
    .map((screen) => ({
      to: `${tab.to}?screen=${screen}`,
      name: SCREEN_LABELS[screen]!,
      section: place(sections, tab.to, `screen=${screen}`).section.label,
    }));
}
