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
 * The five question pages (ADR 0078) laid on the real analytics routes. A section is one menu entry, named as the
 * question it answers; its tabs are real routes, never a third level, and every page under it shows that row and no
 * other. Every route of `groups.ts` sits under exactly one section (`shell-data.test.ts` fails when one does not), and
 * no route is renamed (decision 5).
 */
export type SectionId = 'today' | 'problems' | 'machines' | 'people' | 'reports' | 'guide';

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
}

export interface ShellSection {
  id: SectionId;
  label: MessageKey;
  tabs: ShellTab[];
  /** Lives in the header, not the rail: the Guide is the header's "?" (ADR 0072 decision 5). */
  header?: boolean;
}

const BREAKDOWNS = '/analytics/breakdowns';
const MACHINES = '/analytics/machines';
const FORECAST = '/analytics/forecast-scorecard';
const screenTab = (path: string, screen: string, label?: MessageKey): ShellTab => ({
  to: `${path}?screen=${screen}`,
  label: label ?? SCREEN_LABELS[screen]!,
  ...(label ? { aka: SCREEN_LABELS[screen]! } : {}),
});

/** ADR 0078 decision 2, in its order and with its tab names. */
export const SECTIONS: readonly ShellSection[] = [
  {
    id: 'today',
    label: 'ashell.question.now',
    tabs: [
      { to: '/analytics/today', label: 'ashell.tab.inbox', aka: 'analytics.screen.dashboard' },
      { to: ACTION_CENTER_PATH, label: 'ashell.tab.nudges', aka: 'analytics.screen.action-center' },
      { to: TEAM_FOCUS_PATH, label: 'ashell.tab.owners', aka: 'analytics.screen.team-focus' },
      // The cards a person chose to watch (ADR 0122): last, so the three pages that say what to do stay first.
      { to: DASHBOARDS_PATH, label: 'dsh.tab' },
    ],
  },
  {
    id: 'problems',
    label: 'ashell.question.stop',
    tabs: [
      // The Breakdown explorer opens where MTTR and MTBF is (wireframe S09); its other three routes mark it too.
      {
        to: `${BREAKDOWNS}?screen=a3-mttr-mtbf`,
        label: 'ashell.tab.explorer',
        also: ['a1-bd-pm', 'a2-category-cell', 'shift-kpis'],
      },
      screenTab(BREAKDOWNS, 'a10-problems', 'ashell.tab.problems'),
      screenTab(BREAKDOWNS, 'a6-why-why'),
      screenTab(BREAKDOWNS, 'fix-finder'),
      { to: BREAKDOWNS, label: 'analytics.screen.breakdown-log', group: 'breakdowns' },
    ],
  },
  {
    id: 'machines',
    label: 'ashell.question.hurt',
    tabs: [
      // The register; one machine's page (`/analytics/machines/:id`) opens from it and marks it.
      {
        to: MACHINES,
        label: 'ashell.tab.machines',
        group: 'machines',
        aka: 'analytics.screen.registers',
      },
      screenTab(MACHINES, 'a8-age', 'ashell.tab.age'),
      screenTab(MACHINES, 'oem-analytics', 'ashell.tab.oem'),
      // Bottleneck and forecast, under machines (decision 3).
      {
        to: FORECAST,
        label: 'ashell.tab.riskNext',
        aka: 'analytics.screen.a9-bottleneck-forecast',
      },
      screenTab(MACHINES, 'compare', 'ashell.tab.compare'),
      screenTab(MACHINES, 'a7-footprint'),
      screenTab(MACHINES, 'a5-energy', 'ashell.tab.energy'),
      screenTab(MACHINES, 'cell-change-log', 'ashell.tab.cellMoves'),
    ],
  },
  {
    id: 'people',
    label: 'ashell.question.team',
    // The PM calendar goes under the team (decision 3); Team load stays a side card on Today (decision 4).
    tabs: [
      screenTab(BREAKDOWNS, 'a4-manpower'),
      { to: '/analytics/pm', label: 'ashell.tab.plannedWork', aka: 'pm.screen.calendar' },
      // The manpower planner (ADR 0100): who stands where in each shift, production and maintenance.
      { to: '/analytics/planner', label: 'ashell.tab.planner', needs: 'planner.view' },
    ],
  },
  {
    id: 'reports',
    label: 'ashell.question.month',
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
      // Money Matters under the month (decision 3), for money roles only.
      {
        to: '/analytics/cost',
        label: 'ashell.tab.money',
        money: true,
        aka: 'analytics.screen.money-matters',
      },
      screenTab(FORECAST, 'forecast-lab', 'ashell.tab.forecast'),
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
  return SECTIONS.map((section) => ({
    ...section,
    tabs: section.tabs.filter(
      (tab) => (money || !tab.money) && (!tab.needs || !grants || grants.includes(tab.needs)),
    ),
  }));
}

/** Where a section's menu entry goes: its first tab that is a page of its own (none points elsewhere today), else its first tab. */
export function entryOf(section: ShellSection): string {
  const own = section.tabs.find((tab) => {
    const [path = '', query = ''] = tab.to.split('?');
    return locate(path, query)?.section.id === section.id;
  });
  return (own ?? section.tabs[0])?.to ?? '/analytics';
}

/** How well a tab fits a page: 0 no, 1 a page under the tab's route, 2 the route, 3 the route and its query (or a screen in `also`). */
function fit(tab: ShellTab, pathname: string, search: URLSearchParams): number {
  const [path = '', raw = ''] = tab.to.split('?');
  if (pathname !== path) return pathname.startsWith(`${path}/`) ? 1 : 0;
  const query = new URLSearchParams(raw);
  if (tab.also?.includes(search.get('screen') ?? '')) return 3;
  for (const [key, value] of query) if (search.get(key) !== value) return 0;
  return query.size > 0 ? 3 : 2;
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
): { section: ShellSection; tab: ShellTab | null } {
  const found = locate(pathname, search);
  const section = sections.find((s) => s.id === found?.section.id);
  const tab = section?.tabs.find((t) => t.to === found?.tab.to);
  return tab && section ? { section, tab } : { section: sections[0] ?? SECTIONS[0]!, tab: null };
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
  if (sections.some((section) => section.id === 'today'))
    entries.push({ to: CHECKLIST_PATH, name: 'analytics.screen.data-checklist', section: null });
  for (const entry of entries) {
    const id = `${entry.to} ${entry.name}`;
    if (!seen.has(id)) out.push(entry);
    seen.add(id);
  }
  return out;
}

/** A section, then (when it has a row) each tab under its name and under the page's own name. */
function sectionEntries(section: ShellSection): SearchEntry[] {
  const head: SearchEntry = { to: entryOf(section), name: section.label, section: null };
  if (section.tabs.length < 2) return [head];
  return [
    head,
    ...section.tabs.flatMap((tab) =>
      [tab.label, ...(tab.aka ? [tab.aka] : [])].map((name) => ({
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
