import { readsAnalytics } from '../../../roles.js';
import type { MessageKey } from '@uptimo/shared/i18n';
import {
  ACTION_CENTER_PATH,
  CHECKLIST_PATH,
  SCREEN_LABELS,
  groupFor,
  type GroupId,
} from '../groups.js';

/** Team Focus's route (`dashboard/banners.ts` holds the same string; the shell does not import a screen). */
const TEAM_FOCUS_PATH = '/analytics/today?screen=team-focus';
import { mayReadMoney } from '../../v2/figures/read.js';

/**
 * The menu of five questions (ADR 0072 decision 5) laid on the real analytics routes (86a). A section is one menu entry,
 * named as the question it answers; its tabs are real routes, never a third level. Every route of `groups.ts` sits
 * under exactly one section (`shell-data.test.ts` fails when one does not), and no route is renamed. A page the ADR
 * folds into another (Action Center and Team Focus into Today, BD % and PM, Category and cell and Shift KPIs into the
 * Breakdown explorer) has no tab of its own: its entry is the page it folds into, and the page stays at its route
 * (found by the search, and on the explorer's group row) until the screen that takes it in ships.
 */
export type SectionId = 'today' | 'problems' | 'machines' | 'people' | 'reports' | 'guide';

export interface ShellTab {
  /** The real route, with the query that picks the screen when the group page has several. */
  to: string;
  label: MessageKey;
  /** Money screens: hidden from a login the engine withholds money from (the server's own rule). */
  money?: boolean;
  /** The group whose own screens the search lists under this tab (a group page lists its screens here; a section that names each screen as a tab needs none). */
  group?: GroupId;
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
const screenTab = (path: string, screen: string): ShellTab => ({
  to: `${path}?screen=${screen}`,
  label: SCREEN_LABELS[screen]!,
});

export const SECTIONS: readonly ShellSection[] = [
  {
    id: 'today',
    label: 'ashell.question.now',
    // Action Center and Team Focus fold into Today's one inbox (ADR 0072 decision 3); the Data checklist is the header's pill.
    tabs: [{ to: '/analytics/today', label: 'ashell.section.today' }],
  },
  {
    id: 'problems',
    label: 'ashell.question.stop',
    tabs: [
      // The Breakdown explorer (decision 4) opens where MTTR and MTBF is, the screen it grows from (wireframe S09).
      { to: `${BREAKDOWNS}?screen=a3-mttr-mtbf`, label: 'ashell.tab.explorer' },
      { to: BREAKDOWNS, label: 'analytics.screen.breakdown-log', group: 'breakdowns' },
      screenTab(BREAKDOWNS, 'a10-problems'),
      screenTab(BREAKDOWNS, 'a6-why-why'),
      screenTab(BREAKDOWNS, 'fix-finder'),
    ],
  },
  {
    id: 'machines',
    label: 'ashell.question.hurt',
    tabs: [
      { to: MACHINES, label: 'analytics.screen.registers', group: 'machines' },
      screenTab(MACHINES, 'a8-age'),
      screenTab(MACHINES, 'a7-footprint'),
      screenTab(MACHINES, 'oem-analytics'),
      screenTab(MACHINES, 'a5-energy'),
      screenTab(MACHINES, 'compare'),
      screenTab(MACHINES, 'cell-change-log'),
    ],
  },
  {
    id: 'people',
    label: 'ashell.question.team',
    tabs: [
      // The ADR's order (ADR 0072 decision 5): load, Manpower, Money. Team load is a side card on Today (decision 3), so
      // the menu entry opens Manpower, the section's first page of its own (`entryOf`).
      { to: '/analytics/today', label: 'ashell.tab.teamLoad' },
      screenTab(BREAKDOWNS, 'a4-manpower'),
      { to: '/analytics/cost', label: 'analytics.screen.money-matters', money: true },
    ],
  },
  {
    id: 'reports',
    label: 'ashell.question.month',
    tabs: [
      { to: '/analytics/reports', label: 'analytics.screen.monthly-report' },
      { to: '/analytics/reports?screen=annual-report', label: 'analytics.screen.annual-report' },
      { to: '/analytics/pm', label: 'pm.screen.calendar' },
      { to: '/analytics/forecast-scorecard', label: 'analytics.screen.a9-bottleneck-forecast' },
      {
        to: '/analytics/forecast-scorecard?screen=forecast-lab',
        label: 'analytics.screen.forecast-lab',
      },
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
export function sectionsFor(role: string | undefined): ShellSection[] {
  if (role !== undefined && !readsAnalytics(role))
    return SECTIONS.filter((section) => section.id === 'guide').map((section) => ({ ...section }));
  const money = role === undefined || mayReadMoney(role);
  return SECTIONS.map((section) => ({
    ...section,
    tabs: section.tabs.filter((tab) => money || !tab.money),
  }));
}

/**
 * Where a section's menu entry goes: its first tab that is a page of its own (a tab pointing into another section,
 * as Team load points at Today, is skipped), else its first tab.
 */
export function entryOf(section: ShellSection): string {
  const own = section.tabs.find((tab) => {
    const [path = '', query = ''] = tab.to.split('?');
    return locate(path, query)?.section.id === section.id;
  });
  return (own ?? section.tabs[0])?.to ?? '/analytics';
}

/** How well a tab fits a page: 0 no, 1 a page under the tab's route, 2 the route, 3 the route and its query. */
function fit(tab: ShellTab, pathname: string, search: URLSearchParams): number {
  const [path = '', raw = ''] = tab.to.split('?');
  if (pathname !== path) return pathname.startsWith(`${path}/`) ? 1 : 0;
  const query = new URLSearchParams(raw);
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
 * Sections first, then their tabs, then the screens inside a group page: what the search can open. A screen already
 * listed as a tab under the same name is not listed twice. A login that reads the figures can also find the Data
 * checklist, which lives in the header (ADR 0072 decision 5).
 */
export function searchEntries(sections: readonly ShellSection[]): SearchEntry[] {
  const out: SearchEntry[] = [];
  const seen = new Set<string>();
  const add = (entry: SearchEntry) => {
    const id = `${entry.to} ${entry.name}`;
    if (!seen.has(id)) out.push(entry);
    seen.add(id);
  };
  for (const section of sections) {
    add({ to: entryOf(section), name: section.label, section: null });
    if (section.tabs.length > 1)
      for (const tab of section.tabs) add({ to: tab.to, name: tab.label, section: section.label });
  }
  for (const section of sections)
    for (const tab of section.tabs)
      for (const screen of tab.group ? (groupFor(tab.group)?.screens ?? []) : [])
        if (screen !== 'machine-page')
          add({
            to: `${tab.to}?screen=${screen}`,
            name: SCREEN_LABELS[screen]!,
            section: section.label,
          });
  if (sections.some((section) => section.id === 'today')) {
    // Folded into Today (decision 3), so no tab of their own; they keep their routes and the search keeps finding them.
    add({
      to: ACTION_CENTER_PATH,
      name: 'analytics.screen.action-center',
      section: 'ashell.question.now',
    });
    add({
      to: TEAM_FOCUS_PATH,
      name: 'analytics.screen.team-focus',
      section: 'ashell.question.now',
    });
    add({ to: CHECKLIST_PATH, name: 'analytics.screen.data-checklist', section: null });
  }
  return out;
}
