import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { mayOpenDesk, readsAnalytics } from '../../roles.js';
import type { MessageKey } from '@uptimo/shared/i18n';
import type { IconName } from '../../ui/v2/icons.js';
import type { PaletteEntry } from '../../ui/v2/palette-match.js';
import type { HeaderLink, NavItem } from '../../ui/v2/shell.js';
import type { ProfileLink } from '../../ui/v2/account-sheet.js';
import { settingsAccess } from './settings/model.js';
import { useChatUnread } from './desk/chat-tab.js';
import { CHECKLIST_PATH, DASHBOARDS_PATH, FIGURE_LABELS } from '../analytics/groups.js';
import { DRILL_OF_TILE, drillPath } from './today-drill/read.js';
import { itemsOf } from './data-checklist/adapter.js';
import { KEY as CHECKLIST_KEY } from './data-checklist/live.js';
import { figureOf, type FiguresPart } from './printed-page/printed.js';
import {
  entryOf,
  searchEntries,
  sectionsFor,
  type SearchEntry,
  type SectionId,
} from '../analytics/shell/shell-data.js';
import { keepsDashboard } from '../analytics/shell/from-park.js';

/** Each section's icon; the sections, their names and their first pages are the product's own (the analytics shell). */
const ICON: Record<SectionId, IconName> = {
  today: 'today',
  machines: 'machines',
  problems: 'problems',
  pm: 'wrench',
  spares: 'list',
  people: 'people',
  reports: 'reports',
  park: 'pause',
  guide: 'guide',
};

/**
 * The rail for a v2 screen, with `current` marked as the page you are on: the seven floor-word entries (ADR 0086). A
 * known `role` gets the sections it may open (as v1's menu does), then the way out to the desk if it may work there (as
 * the account menu does); none gets all of them. A login with neither gets the floor and the live board. The Guide is not on the rail: it is the header's "?" (`headerLinks`).
 */
export function navItems(
  current: SectionId,
  role: string | undefined,
  t: (key: MessageKey) => string,
): NavItem[] {
  const sections = sectionsFor(role)
    .filter((s) => !s.header && !s.offMenu)
    .map((s) => ({
      id: s.id,
      label: t(s.label),
      icon: ICON[s.id],
      href: entryOf(s),
      current: s.id === current,
    }));
  const desk: NavItem = {
    id: 'desk',
    label: t('nav.desk'),
    icon: 'list',
    // The Desk opens on Mine (Bhaven's review row 78); the plant head, who has no Mine, opens on Open.
    href: role === 'plant_head' ? '/desk' : '/desk/mine',
    end: true,
  };
  const chat = chatItem(role, t);
  const main = topMenu(sections);
  if (role === undefined || mayOpenDesk(role)) return [...main, ...chat, desk];
  if (sections.length > 0) return [...main, ...chat];
  const [floor, ...rest] = floorRail(t);
  return [floor as NavItem, ...chat, ...rest];
}

/**
 * The top menu's order and groups (Nimish, 21 Dec; ADR 0230): Today, Breakdowns, Machines, PM, Team, Reports, then
 * Chat and the Desk. Spares opens from Machines, so the bar keeps seven names; a grouped item comes right after its
 * parent, which is where the phone menu lists it. Park for later left the menu on 23 Dec 2026 (ADR 0320).
 */
const ORDER: SectionId[] = ['today', 'problems', 'machines', 'pm', 'people', 'reports'];
const GROUPED: Partial<Record<SectionId, SectionId>> = { spares: 'machines' };
function topMenu(sections: NavItem[]): NavItem[] {
  const rank = (item: NavItem) => {
    const at = ORDER.indexOf((GROUPED[item.id as SectionId] ?? item.id) as SectionId);
    return (at < 0 ? ORDER.length : at) * 2 + (GROUPED[item.id as SectionId] ? 1 : 0);
  };
  const shown = new Set(sections.map((item) => item.id));
  return [...sections]
    .sort((a, b) => rank(a) - rank(b))
    .map((item) => {
      const parent = GROUPED[item.id as SectionId];
      // A grouped item whose parent this login cannot open stays on the bar by itself.
      return parent && shown.has(parent) ? { ...item, under: parent } : item;
    });
}

/**
 * The way to the chats (ADR 0126) for a login without the Desk; the TV board reads none. A Desk login (or one not
 * known yet) has its chats in the Desk's Chat tab (ADR 0347, amended 29 Dec), so no Chat entry.
 */
function chatItem(role: string | undefined, t: (key: MessageKey) => string): NavItem[] {
  if (role === undefined || role === 'board' || mayOpenDesk(role)) return [];
  return [{ id: 'chat', label: t('chat.title'), icon: 'inbox', href: CHAT_PATH }];
}

/** Where the Chat screen (S71) lives. */
export const CHAT_PATH = '/chat';

/** The rail on a desk-side page (the desk, the live board): Desk is the page you are on, or Live board for a floor login. */
export function onDeskSide(items: NavItem[]): NavItem[] {
  return items.map((item) => ({ ...item, current: item.id === 'desk' || item.id === 'board' }));
}

/**
 * The rail for a login that reads no figures and works at no desk (operator, board): its own two places, the floor and
 * the live board, so the rail is never empty now the Guide lives in the header (ADR 0072). The server still decides
 * whether this plant shows the live board to the floor.
 */
function floorRail(t: (key: MessageKey) => string): NavItem[] {
  return [
    { id: 'floor', label: t('account.floor'), icon: 'alert', href: '/floor' },
    { id: 'board', label: t('board.title'), icon: 'tv', href: '/desk/board' },
  ];
}

/**
 * What the header holds beside the search (ADR 0072 decision 5, wireframe S01): the Data checklist, as a count of the
 * records to fix when the engine sent one, for a login that reads the figures; then the Guide, as "?", for everyone.
 */
export function headerLinks(
  current: SectionId | null,
  role: string | undefined,
  recordsToFix: number | null,
  /** Loose on purpose: the records count is a plural key (`_one` / `_other`), which `MessageKey` does not name. */
  t: (key: string, values?: Record<string, string | number>) => string,
): HeaderLink[] {
  const guide: HeaderLink = {
    id: 'guide',
    label: t('ashell.header.guide'),
    kind: 'help',
    href: '/analytics/guide',
    current: current === 'guide',
  };
  if (role !== undefined && !readsAnalytics(role)) return [guide];
  const checklist: HeaderLink = {
    id: 'checklist',
    label:
      recordsToFix && recordsToFix > 0
        ? t('ashell.header.records', { count: recordsToFix })
        : t('analytics.screen.data-checklist'),
    href: CHECKLIST_PATH,
    kind: 'pill',
    tone: recordsToFix && recordsToFix > 0 ? 'risk' : 'neutral',
  };
  return [checklist, guide];
}

/**
 * The profile menu's extra rows (review row 21): My dashboard for the admin and the head (moved from Park for later,
 * ADR 0320), Settings for whoever holds a settings right, the Guide for everyone.
 */
export function profileLinks(
  role: string | undefined,
  t: (key: MessageKey) => string,
): ProfileLink[] {
  const guide: ProfileLink = {
    to: '/analytics/guide',
    label: t('review.profile.guide'),
    kind: 'guide',
  };
  if (role === undefined) return [guide];
  const dashboard: ProfileLink[] = keepsDashboard(role)
    ? [{ to: DASHBOARDS_PATH, label: t('dsh.tab'), kind: 'dashboard' }]
    : [];
  const settings: ProfileLink[] =
    settingsAccess(role) === 'allowed'
      ? [{ to: '/settings', label: t('review.profile.settings'), kind: 'settings' }]
      : [];
  return [...dashboard, ...settings, guide];
}

/**
 * How many records the Data checklist asks to fix: the count a light read carries (ADR 0262), else its engine figure's
 * open items; null when it is not computed.
 */
export function recordsToFix(
  reply: (FiguresPart & { checklistCount?: number | null }) | undefined,
): number | null {
  if (reply?.checklistCount !== undefined) return reply.checklistCount;
  const figure = reply && figureOf(reply, CHECKLIST_KEY);
  return figure?.status === 'ready' ? itemsOf(figure.value).length : null;
}

export function useNav(current: SectionId, role?: string): NavItem[] {
  const { t } = useTranslation();
  // Chat lives in the Desk for a Desk login (ADR 0347): the Desk entry carries the unread messages instead.
  const unread = useChatUnread(role !== undefined && mayOpenDesk(role));
  return navItems(current, role, (key) => t(key)).map((item) =>
    item.id === 'desk' && unread ? { ...item, count: unread } : item,
  );
}

/**
 * What the search lists: each entry named in the reader's language, with the section it sits in as its hint, and
 * the section's name among the words a query is held against (so "problems mttr" finds the MTTR screen).
 */
export function paletteEntries(
  entries: readonly SearchEntry[],
  t: (key: MessageKey, values?: Record<string, string>) => string,
): PaletteEntry[] {
  // A second-row item and its page's own old name can read the same (MTTR and MTBF): list that page once.
  const seen = new Set<string>();
  return entries.flatMap((entry) => {
    const text = t(entry.name);
    const parent = entry.section ? t(entry.section) : '';
    if (seen.has(`${entry.to} ${text}`)) return [];
    seen.add(`${entry.to} ${text}`);
    return {
      to: entry.to,
      text,
      hint: entry.section
        ? t('ashell.search.screen', { section: parent })
        : t('ashell.search.section'),
      match: `${text} ${parent}`,
    };
  });
}

/**
 * Today's figures as search rows (Bhaven's review row 2, "any data point"): each figure by its card's name, opening the
 * drill-down behind it. Listed under "Figures", so the header's one search finds them as well as the pages.
 */
export function figureEntries(t: (key: MessageKey) => string): PaletteEntry[] {
  const group = t('ashell.search.figures');
  const hint = t('ashell.search.figure');
  return Object.entries(DRILL_OF_TILE).flatMap(([key, kind]) => {
    const name = FIGURE_LABELS[key];
    if (!name) return [];
    const text = t(name);
    return [{ to: drillPath(kind), text, hint, match: `${text} ${group}`, group }];
  });
}

/**
 * What a login may search beyond the plant's own records: its own sections, their tabs and the screens inside (money
 * only where the engine gives it), and Today's figures where it reads Today.
 */
export function usePaletteEntries(role?: string): PaletteEntry[] {
  const { t } = useTranslation();
  return useMemo(() => {
    const sections = sectionsFor(role);
    const tr = (key: MessageKey, values?: Record<string, string>) => t(key, { ...values });
    const figures = sections.some((s) => s.id === 'today') ? figureEntries(tr) : [];
    return [...paletteEntries(searchEntries(sections), tr), ...figures];
  }, [role, t]);
}
