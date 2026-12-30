import type { MessageKey } from '@uptimo/shared/i18n';
import { useCallback, useEffect, type ReactElement, type ReactNode } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useLocation, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { FIGURES } from '@uptimo/domain';
import { HEAVY_FIGURES } from '@uptimo/shared/figures-parts';
import { getBrand, getMe } from '../../api.js';
import { analyticsFiguresMetaQuery, yearsFrom } from '../../analytics-figures.js';
import { YearPicker } from '../../ui/v2/period-toggle.js';
import { readsAnalytics } from '../../roles.js';
import { type Loaded } from '../../ui/v2/screen-states.js';
import type { DrawerSpec } from '../../ui/v2/drawer.js';
import { EMPTY_HINT, HintedStates } from './state-hint.js';
import { parseDrill, type GroupId } from '../analytics/groups.js';
import type { SectionId } from '../analytics/shell/shell-data.js';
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
import { QuestionTabs } from './section-tabs.js';
import { MonthDaysContext } from '../../ui/chart/chart-months.js';
import { monthDaysOf } from './month-days.js';
import { modelToShow } from './refresh.js';

/** Where a live screen sits: its group, its section of the rail and its own name. */
export type LiveEntry = { group: GroupId; section: SectionId; screen: string };

/** The forecast scorecard's group id: Bottleneck sits under machines and the Forecast Lab under the month (ADR 0078). */
export const FORECAST: GroupId = 'forecast-scorecard';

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
    // A heavy screen's own figure is read too (ADR 0262), so an old link still finds the screen's own figure first.
    liveReply(
      client,
      HEAVY_FIGURES.filter((key) => key === screen),
    ).then(
      (reply) => go(figureForLegacyDrill(reply, asked, screen)),
      () => go(NO_SUCH_FIGURE),
    );
    return () => {
      current = false;
    };
  }, [search, screen, client, navigate]);
}

/**
 * The route a live screen is drawn at, as the question map reads it: the group's route with the screen in the query
 * (the map ignores a query its tab does not name, so one machine's page marks the register it opens from).
 */
export function routeOf(entry: LiveEntry): { pathname: string; search: string } {
  return { pathname: `/analytics/${entry.group}`, search: `screen=${entry.screen}` };
}

/**
 * The row above a page (ADR 0078): its question's tabs. A login that may not read the figures gets none (v1 drew no
 * menu for it), and the Data checklist, which lives in the header, draws none either.
 */
/** Today, which draws the years above its cards itself. */
const TODAY = 'dashboard';
const MACHINE_PAGE = 'machine-page';

function chromeFor(entry: LiveEntry, role: string | undefined): ReactNode {
  if (role !== undefined && !readsAnalytics(role)) return null;
  if (entry.screen === 'data-checklist') return null;
  // Today starts with its own search, the machines down and the years (Bhaven's review rows 2, 14, 17): no tab row.
  if (entry.screen === TODAY) return null;
  // One machine's page is a detail page: no register menu above it (Bhaven's review row 39); Back leads out.
  if (entry.screen === MACHINE_PAGE) return null;
  return <QuestionTabs {...routeOf(entry)} />;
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
export function YearsChoice({ screen }: { screen: string }) {
  const { t } = useTranslation();
  const { search } = useLocation();
  const navigate = useNavigate();
  const role = useQuery({ queryKey: ['me'], queryFn: getMe }).data?.user.role;
  // A login refused the figures (a technician on a machine's page) asks for none (link check, 30 Dec).
  const years =
    useQuery({ ...analyticsFiguresMetaQuery, enabled: role === undefined || readsAnalytics(role) })
      .data?.years ?? [];
  const meaning = yearsMeaning(screen);
  if (meaning === null) return null;
  const value = yearsFrom(search) ?? '';
  const choose = (next: string) => {
    const params = new URLSearchParams(search);
    if (next === '') params.delete('years');
    else params.set('years', next);
    void navigate({ search: params.toString() });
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
    queryKey: analyticsFiguresMetaQuery.queryKey,
    queryFn: analyticsFiguresMetaQuery.queryFn,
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
              {role !== undefined && readsAnalytics(role) && entry.screen !== TODAY ? (
                <YearsChoice screen={entry.screen} />
              ) : null}
              {notice}
            </>
          }
        >
          <MonthDaysContext.Provider value={monthDaysOf(figures)}>
            {children(nav)}
          </MonthDaysContext.Provider>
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
  /** The page's first step, inside the empty state's box (the register's Add machine in a company with no machines). */
  action?: ReactNode;
  /** The page's own drawer while it has no model (the Add machine form opened from that first step). */
  drawer?: DrawerSpec | null;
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
  action,
  drawer = null,
  draw,
  loaded,
  lastGood,
  screen,
}: Omit<PageConfig<K>, 'screen'> & {
  loaded: Loaded<ScreenModel<K>>;
  lastGood?: ScreenModel<K>;
  screen?: K;
}) {
  const { t } = useTranslation();
  const model = modelToShow(loaded, lastGood);
  const heading = t(title);
  return (
    <LiveFrame entry={entry}>
      {(nav) =>
        model ? (
          draw(model, { nav, title: heading })
        ) : (
          <EntityShell nav={nav} title={heading} drawer={drawer}>
            {before}
            <HintedStates
              loaded={loaded}
              hint={screen ? EMPTY_HINT[screen] : undefined}
              emptyText={empty ? t(empty) : undefined}
              action={action}
            />
          </EntityShell>
        )
      }
    </LiveFrame>
  );
}
