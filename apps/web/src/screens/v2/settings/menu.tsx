/* eslint-disable i18next/no-literal-string -- routes, ids and class names only; every visible word goes through t() */
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import type { MessageKey } from '@uptimo/shared/i18n';
import { Icon } from '../../../ui/v2/icons.js';
import { Segmented } from '../../../ui/v2/segmented.js';
import { CHECKLIST_PATH } from '../../analytics/groups.js';
import { guideText } from './guide.js';
import { countLabel } from './jobs.js';
import { entriesOf, entryOf, matches, type Entry } from './menu-model.js';
import type { NavItem } from '../../../ui/v2/shell.js';
import { backTo, SETTINGS_EMERGENCIES } from './back.js';
import { PLANT_GROUPS, type PlantGroup, type PlantPage, type PlantPageSpec } from './pages.js';

/** What this login may open beyond the plant pages: each adds a link under its heading. */
export interface MenuRights {
  /** `settings.sla`: Severity and SLA under Breakdowns and alerts. */
  sla: boolean;
  /** `emergency.close`: the Emergencies log under Records. */
  emergencies: boolean;
  /** Reads the figures: the Data checklist (the records to fix) under Records. */
  checklist: boolean;
}

/**
 * Pages that live elsewhere but are listed here: Severity and SLA (`/desk/settings`, moved from the Desk by Bhaven's
 * review row 74), and Emergencies and the Data checklist, which left Park for later on 23 Dec 2026 (ADR 0320).
 */
export function linksOf(group: PlantGroup, rights: MenuRights): { to: string; key: MessageKey }[] {
  if (group === 'upkeep')
    return rights.sla ? [{ to: '/desk/settings', key: 'deskApp.severitySla' }] : [];
  if (group !== 'records') return [];
  return [
    ...(rights.emergencies
      ? [{ to: '/analytics/emergencies', key: 'ashell.tab.emergencies' as const }]
      : []),
    ...(rights.checklist
      ? [{ to: CHECKLIST_PATH, key: 'analytics.screen.data-checklist' as const }]
      : []),
  ];
}

/**
 * Where each page from elsewhere sits in the menu (29 Dec 2026): the Data checklist with Company (setting up), the
 * Emergencies log with Breakdowns and alerts. `linksOf` still lists them as Park's later home did.
 */
const HOME: Record<string, PlantGroup> = {
  [CHECKLIST_PATH]: 'plant',
  '/analytics/emergencies': 'upkeep',
};
function outLinks(group: PlantGroup, rights: MenuRights) {
  const all = PLANT_GROUPS.flatMap((g) => linksOf(g, rights).map((link) => ({ link, g })));
  return all.filter(({ link, g }) => (HOME[link.to] ?? g) === group).map(({ link }) => link);
}

/** The Emergencies log opened from here keeps the Settings menu (`?in=settings`, 29 Dec); the rest open as they are. */
const hrefOf = (to: string) => (to === '/analytics/emergencies' ? SETTINGS_EMERGENCIES : to);

type T = ReturnType<typeof useTranslation>['t'];
const entryLabel = (e: Entry, t: T) => t(e.head.entryKey ?? e.head.key);
const tabLabel = (p: PlantPageSpec, t: T) => t(p.tabKey ?? p.key);

/** One menu row: the entry's name (Jobs with its failed count); on the phone home, the first page's sub line too. */
function EntryLink(p: {
  entry: Entry;
  page: PlantPage;
  failed: number;
  phone: boolean;
  sub?: string;
}) {
  const { t } = useTranslation();
  const { head } = p.entry;
  const current = p.entry.tabs.some((tab) => tab.page === p.page);
  const name =
    head.page === 'jobs' && p.failed > 0
      ? t('jobs.menu.withCount', { n: countLabel(p.failed) })
      : entryLabel(p.entry, t);
  return (
    <li>
      <Link to={`/settings/${head.page}`} aria-current={current ? 'page' : undefined}>
        <span>{name}</span>
        {p.sub ? <span className="v2-sub">{p.sub}</span> : null}
        {p.phone ? (
          <>
            {' '}
            <span>{t(`${head.key}.sub`)}</span>
            <Icon name="chevronRight" size={14} />
          </>
        ) : null}
      </Link>
    </li>
  );
}

/** The words a search looks through for one entry: its name, its tabs, and what each of its pages does (S84). */
function wordsOf(e: Entry, t: T): string[] {
  return [
    entryLabel(e, t),
    ...e.tabs.flatMap((tab) => [tabLabel(tab, t), t(tab.key), guideText(tab.page, t).what]),
  ];
}

function Found(p: {
  pages: readonly PlantPageSpec[];
  typed: string;
  page: PlantPage;
  failed: number;
}) {
  const { t } = useTranslation();
  const found = PLANT_GROUPS.flatMap((g) =>
    entriesOf(p.pages, g)
      .filter((e) => matches(wordsOf(e, t), p.typed))
      .map((entry) => ({ entry, group: g })),
  );
  if (found.length === 0)
    return <p className="v2-sub">{t('settingsMenu.find.none', { text: p.typed })}</p>;
  return (
    <ul>
      {found.map(({ entry, group }) => (
        <EntryLink
          key={entry.head.page}
          entry={entry}
          page={p.page}
          failed={p.failed}
          phone={false}
          sub={t('settingsMenu.find.in', { entry: t(`review.settings.group.${group}`) })}
        />
      ))}
    </ul>
  );
}

function Heading(
  p: { group: PlantGroup; entries: Entry[]; out: { to: string; key: MessageKey }[] } & Rows,
) {
  const { t } = useTranslation();
  const rows = p.entries.map((entry) => (
    <EntryLink
      key={entry.head.page}
      entry={entry}
      page={p.page}
      failed={p.failed}
      phone={p.phone}
    />
  ));
  // A page listed here that lives elsewhere is marked while it is open, like the plant pages (29 Dec).
  const location = useLocation();
  const here = location.pathname + location.search;
  const links = p.out.map((link) => (
    <li key={link.to}>
      <Link
        to={hrefOf(link.to)}
        aria-current={here.startsWith(hrefOf(link.to)) ? 'page' : undefined}
      >
        {/* On the phone list each row ends in an arrow, these too (design sweep, 30 Dec). */}
        <span>{t(link.key)}</span>
        {p.phone ? <Icon name="chevronRight" size={14} /> : null}
      </Link>
    </li>
  ));
  return (
    <section>
      <h3>{t(`review.settings.group.${p.group}`)}</h3>
      {/* Severity and SLA comes first under Breakdowns and alerts: how serious, then who is called. */}
      <ul>{p.group === 'upkeep' ? [...links, ...rows] : [...rows, ...links]}</ul>
    </section>
  );
}

type Rows = { page: PlantPage; failed: number; phone: boolean };

/**
 * The Settings menu (29 Dec 2026, Nimish): seven bold headings by what a person is trying to do, one row per entry
 * (its related pages are tabs on it), the open entry marked like the main menu, and a box that finds a setting by its
 * name or what it does. A heading this login has nothing under is left out. Wide and phone list the same.
 */
export function SettingsMenu(p: { pages: readonly PlantPageSpec[]; rights: MenuRights } & Rows) {
  const { t } = useTranslation();
  const [typed, setTyped] = useState('');
  return (
    <nav aria-label={t('plant.menu')} className="v2-settings-groups">
      <label className="v2-table-search">
        <Icon name="search" />
        <input
          type="search"
          aria-label={t('settingsMenu.find')}
          placeholder={t('settingsMenu.find')}
          value={typed}
          onChange={(e) => setTyped(e.target.value)}
        />
      </label>
      {typed.trim() ? (
        <Found pages={p.pages} typed={typed} page={p.page} failed={p.failed} />
      ) : (
        PLANT_GROUPS.map((group) => {
          const entries = entriesOf(p.pages, group);
          const out = outLinks(group, p.rights);
          if (entries.length === 0 && out.length === 0) return null;
          return <Heading key={group} group={group} entries={entries} out={out} {...p} />;
        })
      )}
    </nav>
  );
}

/** The open entry's pages as tabs above the page (one row, the open page pressed); none for a single-page entry. */
export function EntryTabs({ pages, page }: { pages: readonly PlantPageSpec[]; page: PlantPage }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const entry = entryOf(pages, page);
  const tabs = entry?.tabs.filter((tab) => !tab.notTab) ?? [];
  if (!entry || tabs.length < 2 || !tabs.some((tab) => tab.page === page)) return null;
  return (
    <div className="v2-settings-tabs">
      <Segmented
        label={t('settingsMenu.tabs', { entry: entryLabel(entry, t) })}
        options={tabs.map((tab) => ({ key: tab.page, label: tabLabel(tab, t) }))}
        value={page}
        onChange={(to) => navigate(`/settings/${to}`)}
      />
    </div>
  );
}

/**
 * Settings' menu in the app menu's place (29 Dec 2026, Nimish: "why would you have this main menu also, then the
 * settings menu, and then this page?"): Back to the last page outside Settings at the top, the Settings menu, and the
 * way out to the Desk at the foot, as on every screen. One menu, and the page has the rest of the width.
 */
export function SettingsRail(
  p: { pages: readonly PlantPageSpec[]; rights: MenuRights; desk?: NavItem } & Rows,
) {
  const { t } = useTranslation();
  const { desk, ...menu } = p;
  return (
    <>
      <Link to={backTo()} className="v2-settings-back">
        <Icon name="chevronRight" size={18} />
        <span>{t('settingsMenu.back')}</span>
      </Link>
      <SettingsMenu {...menu} />
      {desk ? (
        <Link to={desk.href} data-end="">
          <Icon name={desk.icon} size={18} />
          <span>{desk.label}</span>
        </Link>
      ) : null}
    </>
  );
}
