import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { mayOpenDesk, readsAnalytics } from '../../roles.js';
import type { MessageKey } from '@uptimo/shared/i18n';
import type { IconName } from '../../ui/v2/icons.js';
import type { PaletteEntry } from '../../ui/v2/palette-match.js';
import type { NavItem } from '../../ui/v2/shell.js';
import type { HeaderLink } from '../../ui/v2/shell-header.js';
import { CHECKLIST_PATH } from '../analytics/groups.js';
import { itemsOf } from './data-checklist/adapter.js';
import { KEY as CHECKLIST_KEY } from './data-checklist/live.js';
import { figureOf, type FiguresPart } from './printed-page/printed.js';
import {
  searchEntries,
  sectionsFor,
  type SearchEntry,
  type SectionId,
} from '../analytics/shell/shell-data.js';

/** Each section's icon; the sections, their names and their first pages are the product's own (the analytics shell). */
const ICON: Record<SectionId, IconName> = {
  today: 'today',
  problems: 'problems',
  machines: 'machines',
  people: 'people',
  reports: 'reports',
  guide: 'guide',
};

/**
 * The rail for a v2 screen, with `current` marked as the page you are on: the five questions (ADR 0069 decision 5). A
 * known `role` gets the sections it may open (as v1's menu does), then the way out to the desk if it may work there (as
 * the account menu does); none gets all of them. The Guide is not on the rail: it is the header's "?" (`headerLinks`).
 */
export function navItems(
  current: SectionId,
  role: string | undefined,
  t: (key: MessageKey) => string,
): NavItem[] {
  const sections = sectionsFor(role)
    .filter((s) => !s.header)
    .map((s) => ({
      id: s.id,
      label: t(s.label),
      icon: ICON[s.id],
      href: s.tabs[0]?.to ?? '/analytics',
      current: s.id === current,
    }));
  const desk: NavItem = {
    id: 'desk',
    label: t('nav.desk'),
    icon: 'list',
    href: '/desk',
    end: true,
  };
  return role === undefined || mayOpenDesk(role) ? [...sections, desk] : sections;
}

/**
 * What the header holds beside the search (ADR 0069 decision 5, wireframe S01): the Data checklist, as a count of the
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
    icon: 'guide',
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
    tone: recordsToFix && recordsToFix > 0 ? 'risk' : 'neutral',
  };
  return [checklist, guide];
}

/** How many records the Data checklist asks to fix: its engine figure's open items; null when it is not computed. */
export function recordsToFix(reply: FiguresPart | undefined): number | null {
  const figure = reply && figureOf(reply, CHECKLIST_KEY);
  return figure?.status === 'ready' ? itemsOf(figure.value).length : null;
}

export function useNav(current: SectionId, role?: string): NavItem[] {
  const { t } = useTranslation();
  return navItems(current, role, (key) => t(key));
}

/**
 * What the search lists: each entry named in the reader's language, with the section it sits in as its hint, and
 * the section's name among the words a query is held against (so "problems mttr" finds the MTTR screen).
 */
export function paletteEntries(
  entries: readonly SearchEntry[],
  t: (key: MessageKey, values?: Record<string, string>) => string,
): PaletteEntry[] {
  return entries.map((entry) => {
    const text = t(entry.name);
    const parent = entry.section ? t(entry.section) : '';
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

/** The pages a login may search: its own sections, their tabs and the screens inside (money only where the engine gives it). */
export function usePaletteEntries(role?: string): PaletteEntry[] {
  const { t } = useTranslation();
  return useMemo(
    () => paletteEntries(searchEntries(sectionsFor(role)), (key, values) => t(key, { ...values })),
    [role, t],
  );
}
