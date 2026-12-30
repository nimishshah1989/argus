import {
  createContext,
  useContext,
  useEffect,
  type ComponentProps,
  type ReactNode,
  useMemo,
} from 'react';
import type { MessageKey } from '@uptimo/shared/i18n';
import { useTranslation } from 'react-i18next';
import { Navigate, useLocation, useNavigate } from 'react-router-dom';
import type { DrawerSpec } from '../../../ui/v2/drawer.js';
import {
  EntityHrefContext,
  EntityOpenContext,
  EntityOpensContext,
  type EntityRef,
} from '../../../ui/v2/entity-chip.js';
import { ScreenStates, type Loaded } from '../../../ui/v2/screen-states.js';
import { RowsBehind, type RowsBehindModel } from '../../../ui/v2/domain/rows-behind.js';
import { DrillOpenContext } from '../../../ui/v2/drill.js';
import { NavigateContext, Shell } from '../../../ui/v2/shell.js';
import { useScreenModel, type Provider } from '../data.js';
import { profileLinks, usePaletteEntries } from '../nav.js';
import { ProfileMenu } from '../../../ui/v2/account-sheet.js';
import { mayOpenDesk, readsAnalytics } from '../../../roles.js';
import { usePlantFind } from '../search/find.js';
import type { SectionId } from '../../analytics/shell/shell-data.js';
import { tabWords, titleFor } from '../../analytics/shell/tab-title.js';
import { EntityDetail } from './Detail.js';
import { entityHref } from './href.js';
import type { EntityModel } from './model.js';
import { rowsWords } from '../rows-behind/words.js';
import { useEntityParam, useFigureParam } from './url.js';
import { rememberOutside } from '../settings/back.js';
import { ScopeContext, homeLink } from '../destinations.js';

/** What a screen that holds an entity live gives the drawer instead of the port's version of it. */
export type LocalEntity = Pick<DrawerSpec, 'label' | 'content'>;
export type EntityShellProps = Omit<
  ComponentProps<typeof Shell>,
  'drawer' | 'search' | 'plant' | 'at'
> & {
  /** A screen's own version of an entity it holds live (a decision with its Decide button); null falls through to the port. */
  local?: (ref: EntityRef) => LocalEntity | null;
  /** Where the rows behind a figure come from; the app's own (the engine's drill) when left out. A preview or a test may pass its own. */
  rows?: Provider<'rows-behind'>;
  /** A screen's own drawer (the desk's ticket beside its list), shown while the URL opens no entity or figure. */
  drawer?: DrawerSpec | null;
};

/** What a route puts above every screen inside it (the section's other screens): a screen draws it without knowing. */
export const ChromeContext = createContext<ReactNode>(null);

/**
 * Who is signed in as far as the frame needs: the role decides which pages the search lists and the header links, the
 * company is the plant's name, `recordsToFix` the Data checklist's count for the header badge (null: not computed),
 * `section` the rail section of the page (the Guide's "?" is marked on the Guide). A preview has none (every page).
 */
export const WhoContext = createContext<{
  role?: string;
  company?: string;
  recordsToFix?: number | null;
  section?: SectionId;
}>({});

/** Asked for while the drawer is closed or a screen holds the entity itself: nothing is fetched, so it never answers. */
const NOT_ASKED: Provider<'entity'> = () => new Promise(() => {});
const NONE: EntityRef = { kind: 'machine', id: '' };
const NO_FIGURE = { figure: '' };
const NOT_ASKED_ROWS: Provider<'rows-behind'> = () => new Promise(() => {});
const same = (a: EntityRef | null, b: EntityRef) => a?.kind === b.kind && a.id === b.id;

/**
 * The model for what the URL asks for. A result for a thing no longer asked for (the reader moved to another before
 * it arrived) is not shown: the drawer says "loading" until the right one is here.
 */
function useEntity(asked: EntityRef | null, fetch: boolean): Loaded<EntityModel> {
  // The params change when a screen stops holding the entity, so that starts the load a never-answering provider skipped.
  const params = asked && fetch ? asked : NONE;
  const loaded = useScreenModel('entity', params, asked && fetch ? undefined : NOT_ASKED);
  const m = loaded.model;
  const current = loaded.state === 'ready' && m && asked && same(asked, { kind: m.kind, id: m.id });
  return current || loaded.state !== 'ready'
    ? loaded
    : { ...loaded, state: 'loading', model: undefined };
}

function useEntityDrawer(
  asked: EntityRef | null,
  close: () => void,
  local: EntityShellProps['local'],
): DrawerSpec | null {
  const { t } = useTranslation();
  const here = asked && local ? local(asked) : null;
  const loaded = useEntity(asked, !here);
  if (!asked) return null;
  // The detail is a full page already (ADR 0170); only a cell has a further page of its own, its machines in the register.
  const common = {
    id: `${asked.kind}:${asked.id}`,
    onClose: close,
    ...(asked.kind === 'cell'
      ? { fullPage: { href: entityHref(asked), label: t('ashell.entity.fullPage') } }
      : {}),
  };
  if (here) return { ...common, ...here };
  return {
    ...common,
    label: loaded.model?.label ?? t('common.loading'),
    content: (
      <ScreenStates loaded={loaded} emptyText={t('ashell.entity.notFound')}>
        {(model) => <EntityDetail model={model} />}
      </ScreenStates>
    ),
  };
}

/**
 * The drawer for the rows behind the figure the URL names (`?drawer=figure:<key>`): the figure's name while they load,
 * then the figure, its value and what it counted, the rows, and where they came from.
 */
function useRowsDrawer(
  figure: string | null,
  close: () => void,
  given: Provider<'rows-behind'> | undefined,
): DrawerSpec | null {
  const { t } = useTranslation();
  const loaded = useScreenModel(
    'rows-behind',
    figure ? { figure } : NO_FIGURE,
    figure ? given : NOT_ASKED_ROWS,
  );
  const scope = useContext(ScopeContext);
  if (!figure) return null;
  const home = homeLink(figure, scope, (key, values) => t(key as MessageKey, { ...values }));
  const current: Loaded<RowsBehindModel> =
    loaded.state === 'ready' && loaded.model?.figure !== figure
      ? { ...loaded, state: 'loading', model: undefined }
      : loaded;
  return {
    id: `figure:${figure}`,
    label: current.model?.label ?? t('common.loading'),
    onClose: close,
    // The page that explains the figure, when it is not the page underneath (ADR 0060).
    ...(home ? { fullPage: home } : {}),
    content: (
      <RowsBehind
        loaded={current}
        words={rowsWords((key, values) => t(key as MessageKey, { ...values })).table}
      />
    ),
  };
}

/**
 * A machine has its own page, so its name is a link there and it never opens in the drawer (ADR 0085). The page is for
 * anyone who works at the desk; an operator or the shared board login keeps the drawer it had, never a refused page.
 */
const pageFor =
  (role: string | undefined) =>
  (ref: EntityRef): string | null =>
    ref.kind === 'machine' && (role === undefined || mayOpenDesk(role)) ? entityHref(ref) : null;

/** A machine opens for everyone (its page, or the drawer); the rest open from the figures, so only with Analytics. */
const opensFor =
  (role: string | undefined) =>
  (ref: EntityRef): boolean =>
    ref.kind === 'machine' || role === undefined || readsAnalytics(role);

/**
 * The v2 shell for every screen: the kit's `Shell` with the entity drawer wired to the URL (`?drawer=kind:id`). A
 * machine named anywhere inside (a chip, a row, a square) goes straight to that machine's page; a link that still asks
 * for a machine in the drawer (`?drawer=machine:TC-12`, pasted or bookmarked) lands on the page too. A cell, person
 * or decision opens as a full page over the page (ADR 0170) through `EntityOpenContext`; pressing the open one again closes it. The drawer's
 * content comes from the screen's own `local`, else from the `entity` port. A figure's control opens the rows behind
 * it (`?drawer=figure:<key>`) through `DrillOpenContext`. The rail's links and the search go through the router (no
 * reload), and the search lists the plant's machines, tickets and people that match, then the pages the login's role
 * may open.
 */
export function EntityShell({ local, rows, drawer = null, children, ...shell }: EntityShellProps) {
  const { role, company } = useContext(WhoContext);
  const pageOf = useMemo(() => pageFor(role), [role]);
  const { current: asked, open, close } = useEntityParam();
  const page = asked ? pageOf(asked) : null;
  const current = page === null ? asked : null;
  const figure = useFigureParam();
  const entityDrawer = useEntityDrawer(current, close, local);
  const rowsDrawer = useRowsDrawer(figure.current, figure.close, rows);
  const chrome = useContext(ChromeContext);
  const pages = usePaletteEntries(role);
  const find = usePlantFind(role);
  const { t } = useTranslation();
  // Bhaven's review rows 21 and 26: no "records to fix" pill and no "?" in the header; the Guide and Settings sit
  // in the profile menu, and the Data checklist waits on the Park for later page.
  const profile = profileLinks(role, (key) => t(key));
  const navigate = useNavigate();
  const location = useLocation();
  const here = location.pathname + location.search;
  const words = tabWords(location.pathname, location.search);
  useEffect(() => rememberOutside(here), [here]);
  const press = (ref: EntityRef) => {
    const to = pageOf(ref);
    if (to !== null) return navigate(to, { replace: to === location.pathname });
    return same(current, ref) ? close() : open(ref);
  };
  const drill = (d: { figure: string }) =>
    figure.current === d.figure ? figure.close() : figure.open(d.figure);
  if (page !== null) return <Navigate to={page} replace />;
  return (
    <DrillOpenContext.Provider value={drill}>
      <EntityHrefContext.Provider value={pageOf}>
        <EntityOpensContext.Provider value={opensFor(role)}>
          <EntityOpenContext.Provider value={press}>
            <NavigateContext.Provider value={(to, options) => navigate(to, options)}>
              <Shell
                {...shell}
                title={titleFor(shell.title, words ? t(words) : null)}
                plant={company}
                search={pages}
                find={find}
                account={<ProfileMenu links={profile} />}
                at={location.pathname + location.search}
                drawer={rowsDrawer ?? entityDrawer ?? drawer}
              >
                {chrome}
                {children}
              </Shell>
            </NavigateContext.Provider>
          </EntityOpenContext.Provider>
        </EntityOpensContext.Provider>
      </EntityHrefContext.Provider>
    </DrillOpenContext.Provider>
  );
}
