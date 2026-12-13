import type { MessageKey } from '@uptimo/shared/i18n';
import { useCallback, useEffect, type ReactElement, type ReactNode } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useLocation, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { FIGURES } from '@uptimo/domain';
import { analyticsFiguresQuery, getBrand, getMe, useAnalyticsFigures } from '../../api.js';
import { yearsFrom } from '../../analytics-figures.js';
import { YearPicker } from '../../ui/v2/period-toggle.js';
import { readsAnalytics } from '../../roles.js';
import { Segmented } from '../../ui/v2/segmented.js';
import { ScreenStates, type Loaded } from '../../ui/v2/screen-states.js';
import { SCREEN_LABELS, groupFor, parseDrill, type GroupId } from '../analytics/groups.js';
import { sectionsFor, type SectionId } from '../analytics/shell/shell-data.js';
import type { NavItem } from '../../ui/v2/shell.js';
import { type ScreenModel } from './data.js';
import { DestinationContext } from '../../ui/v2/drill.js';
import { ScopeContext, destinationOf } from './destinations.js';
import { ChromeContext, EntityShell, WhoContext } from './entity/EntityShell.js';
import { liveReply } from './figures/live.js';
import {
  NO_SUCH_FIGURE,
  figureForLegacyDrill,
  searchForLegacyDrill,
} from './rows-behind/legacy.js';
import { recordsToFix, useNav } from './nav.js';
import { SectionTabs } from './section-tabs.js';
import { modelToShow } from './refresh.js';

/** Where a live screen sits: its group, its section of the rail and its own name. */
export type LiveEntry = { group: GroupId; section: SectionId; screen: string };

const NAV_LABEL: Partial<Record<GroupId, MessageKey>> = {
  machines: 'analytics.machines.nav',
  breakdowns: 'analytics.breakdowns.nav',
};

/** The forecast's screens keep their row's old name, "Screens in Reliability & forecast" (`live-frame.test.ts` reads it). */
export const FORECAST: GroupId = 'forecast-scorecard';

/** The other screens of the group, as one row above the page, so the section stays reachable from a v2 screen. */
function ScreenTabs({ group, current }: { group: GroupId; current: string }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const screens = (groupFor(group)?.screens ?? []).filter((screen) => screen !== 'machine-page');
  const named = NAV_LABEL[group];
  const label =
    group === FORECAST
      ? t('ashell.tabs', { section: t('ashell.section.reliability') })
      : group === 'reports'
        ? t('ashell.tabs', { section: t('ashell.section.reports') })
        : t(named ?? 'analytics.menu');
  return (
    <Segmented
      label={label}
      options={screens.map((screen) => ({
        key: screen,
        label: t(SCREEN_LABELS[screen] ?? 'analytics.screen.unknown'),
      }))}
      value={current}
      onChange={(screen) => navigate(`/analytics/${group}?screen=${screen}`)}
    />
  );
}

/**
 * Today's screens as one row above the page: each tab is its own route, as the section's tabs are in the v1 shell. Today
 * is one page now (ADR 0072 decision 3), so a section of one tab draws no row.
 */
function TodayTabs() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const role = useQuery({ queryKey: ['me'], queryFn: getMe }).data?.user.role;
  const tabs = sectionsFor(role).find((section) => section.id === 'today')?.tabs ?? [];
  if (tabs.length < 2) return null;
  return (
    <Segmented
      label={t('ashell.tabs', { section: t('ashell.section.today') })}
      options={tabs.map((tab) => ({ key: tab.to, label: t(tab.label) }))}
      value={tabs[0]?.to ?? ''}
      onChange={(to) => navigate(to)}
    />
  );
}

/**
 * An old v1 link (`?drill=<type>:<ids>`, from a tile, a bookmark or a pasted address) opens the same rows in the rows
 * panel: the figure those ids belong to is found in the engine's reply and the address becomes `?drawer=figure:<key>`.
 * Ids no figure counts open the panel with nothing in it, never a v1 table.
 */
function useLegacyDrill(screen: string) {
  const { search } = useLocation();
  const navigate = useNavigate();
  const client = useQueryClient();
  useEffect(() => {
    const asked = parseDrill(new URLSearchParams(search).get('drill'));
    if (!asked) return;
    let current = true;
    const go = (figure: string) =>
      current && navigate({ search: searchForLegacyDrill(search, figure) }, { replace: true });
    liveReply(client).then(
      (reply) => go(figureForLegacyDrill(reply, asked, screen)),
      () => go(NO_SUCH_FIGURE),
    );
    return () => {
      current = false;
    };
  }, [search, screen, client, navigate]);
}

/** The route of a page in "Is the team coping": Money Matters is its group's own route, Manpower a breakdowns screen. */
const peopleRoute = (entry: LiveEntry) =>
  entry.group === 'cost' ? '/analytics/cost' : `/analytics/${entry.group}?screen=${entry.screen}`;

/**
 * The row of screens above a page. A login that may not read the figures gets none (v1 drew no menu for it); Today's,
 * the PM calendar's and Is the team coping's screens are the tabs of their section; every other group's are its own.
 */
function chromeFor(entry: LiveEntry, role: string | undefined): ReactNode {
  if (role !== undefined && !readsAnalytics(role)) return null;
  if (entry.group === 'today') return <TodayTabs />;
  // eslint-disable-next-line i18next/no-literal-string -- a section id and a route, not copy
  if (entry.group === 'pm') return <SectionTabs section="reports" current="/analytics/pm" />;
  // Is the team coping (ADR 0072 decision 5): Manpower and Money Matters sit beside Team load, as the section's tabs.
  if (entry.section === 'people')
    return <SectionTabs section={entry.section} current={peopleRoute(entry)} />;
  return <ScreenTabs group={entry.group} current={entry.screen} />;
}

/**
 * What the years picked do to a screen's figures (ADR 0063): `span` when at least one of them reads the period, else
 * what they all read instead (the plant on the day, or every year on purpose); null for a screen with no figure.
 */
export function yearsMeaning(screen: string): 'span' | 'asOf' | 'history' | null {
  const reads = FIGURES.filter((figure) => figure.screen === screen).map((figure) => figure.reads);
  if (reads.length === 0) return null;
  if (reads.some((read) => read === undefined)) return 'span';
  return reads.every((read) => read === 'history') ? 'history' : 'asOf';
}

/**
 * The one year picker of every analytics screen, in the shell header: the choice lives in the address (`?years=`), so
 * Back, a shared link and a reload keep it, and every figures read below takes it from there. A screen the years do
 * not move says so under the picker.
 */
function YearsChoice({ screen }: { screen: string }) {
  const { t } = useTranslation();
  const { search } = useLocation();
  const navigate = useNavigate();
  const years = useAnalyticsFigures().data?.years ?? [];
  const meaning = yearsMeaning(screen);
  if (meaning === null) return null;
  const value = yearsFrom(search) ?? '';
  const choose = (next: string) => {
    const params = new URLSearchParams(search);
    if (next === '') params.delete('years');
    else params.set('years', next);
    navigate({ search: params.toString() });
  };
  return (
    <>
      <YearPicker years={years} value={value} onChange={choose} />
      {value !== '' && meaning !== 'span' ? (
        <p className="v2-sub">
          {t(meaning === 'asOf' ? 'insight.years.asOf' : 'insight.years.history')}
        </p>
      ) : null}
    </>
  );
}

/** A screen's frame: the rail by the login's role, the section's screens above, and the figures' states in place of the page. */
export function LiveFrame({
  entry,
  notice = null,
  children,
}: {
  entry: LiveEntry;
  /** A line under the row of screens, such as "Showing the last answer" while a refresh has failed. */
  notice?: ReactNode;
  children: (nav: ReturnType<typeof useNav>) => ReactNode;
}) {
  const role = useQuery({ queryKey: ['me'], queryFn: getMe }).data?.user.role;
  const { t } = useTranslation();
  const brand = useQuery({ queryKey: ['brand'], queryFn: getBrand }).data?.company;
  const nav = useNav(entry.section, role);
  // The header's records-to-fix badge reads the same cached figures the screen reads; a login refused them asks for none.
  const figures = useQuery({
    queryKey: analyticsFiguresQuery.queryKey,
    queryFn: analyticsFiguresQuery.queryFn,
    enabled: role !== undefined && readsAnalytics(role),
  }).data;
  useLegacyDrill(entry.screen);
  return (
    <DestinationScope screen={entry.screen}>
      <WhoContext.Provider
        value={{
          role,
          company: brand || t('analytics.title'),
          recordsToFix: recordsToFix(figures),
          section: entry.section,
        }}
      >
        <ChromeContext.Provider
          value={
            <>
              {chromeFor(entry, role)}
              {role !== undefined && readsAnalytics(role) ? (
                <YearsChoice screen={entry.screen} />
              ) : null}
              {notice}
            </>
          }
        >
          {children(nav)}
        </ChromeContext.Provider>
      </WhoContext.Provider>
    </DestinationScope>
  );
}

/** Every card inside finds where it goes in the one destinations map, scoped to this screen (ADR 0060). */
export function DestinationScope({ screen, children }: { screen: string; children: ReactNode }) {
  const { t } = useTranslation();
  const destination = useCallback(
    (id: string, label: string) =>
      destinationOf(screen, id, label, (key, values) => t(key as MessageKey, { ...values })),
    [screen, t],
  );
  return (
    <ScopeContext.Provider value={screen}>
      <DestinationContext.Provider value={destination}>{children}</DestinationContext.Provider>
    </ScopeContext.Provider>
  );
}

export type ModelKey =
  | 'dashboard'
  | 'machines-register'
  | 'age'
  | 'oem'
  | 'footprint'
  | 'fix-finder'
  | 'problem-analysis'
  | 'energy'
  | 'bottleneck'
  | 'forecast-lab'
  | 'shift-kpis'
  | 'manpower'
  | 'why-why'
  | 'bd-pm'
  | 'category-cell'
  | 'mttr-mtbf'
  | 'data-checklist'
  | 'team-focus'
  | 'monthly-report'
  | 'annual-report'
  | 'money-matters';

export type PageConfig<K extends ModelKey> = {
  entry: LiveEntry;
  screen: K;
  title: MessageKey;
  /** What the screen says when the model is null: a figure the engine has not computed says so, not "nothing to show". */
  empty?: MessageKey;
  /** Above the states while the page has no model (the Dashboard's Action Center count, as in v1). */
  before?: ReactNode;
  draw: (model: ScreenModel<K>, shell: { nav: NavItem[]; title: string }) => ReactElement;
};

/**
 * What a model page shows for where its load stands: the model when there is one to draw, else the states in the shell,
 * under the screen's own title in every state.
 */
export function ModelFrame<K extends ModelKey>({
  entry,
  title,
  empty,
  before,
  draw,
  loaded,
  lastGood,
}: Omit<PageConfig<K>, 'screen'> & { loaded: Loaded<ScreenModel<K>>; lastGood?: ScreenModel<K> }) {
  const { t } = useTranslation();
  const model = modelToShow(loaded, lastGood);
  const heading = t(title);
  return (
    <LiveFrame entry={entry}>
      {(nav) =>
        model ? (
          draw(model, { nav, title: heading })
        ) : (
          <EntityShell nav={nav} title={heading}>
            {before}
            <ScreenStates loaded={loaded} emptyText={empty ? t(empty) : undefined}>
              {() => null}
            </ScreenStates>
          </EntityShell>
        )
      }
    </LiveFrame>
  );
}
