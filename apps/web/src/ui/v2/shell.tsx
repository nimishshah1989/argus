/* eslint-disable i18next/no-literal-string -- icon names and typed unions only; every visible word comes in as a prop or t() */
import {
  createContext,
  useContext,
  useEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type MouseEvent,
  type ReactNode,
  type TransitionEvent,
} from 'react';
import { useTranslation } from 'react-i18next';
import { Drawer, useDrawerFrame, type DrawerSpec } from './drawer.js';
import { Icon, type IconName } from './icons.js';
import { Palette } from './palette.js';
import { fixedZone, jumpTo, useSections, type PageSection } from './on-this-page.js';
import type { PaletteEntry, PaletteFind } from './palette-match.js';
import { Header, type HeaderLink } from './shell-header.js';

export type { HeaderLink } from './shell-header.js';

export type NavItem = {
  id: string;
  label: string;
  icon: IconName;
  href: string;
  current?: boolean;
  /** Sits at the foot of the rail, apart from the sections (the way out to the desk). */
  end?: boolean;
  /**
   * The id of the item it is grouped under on a wide screen's top menu (ADR 0230): drawn in that item's drop-down
   * instead of the bar, and right after it in the phone menu.
   */
  under?: string;
};

/**
 * How the shell goes to another page without reloading this one. The kit does not know the router, so the app's shell
 * provides it; with none around, as in a test, a link is an ordinary address and the browser loads it.
 */
type Go = (to: string, options?: { replace?: boolean }) => void;
export const NavigateContext = createContext<Go>((to, options) =>
  options?.replace ? window.location.replace(to) : window.location.assign(to),
);

/**
 * Opens the header's search from inside the page (Bhaven's review row 2: Today's hero search box). Null where the shell
 * has no search, so a page draws no box that would do nothing.
 */
export const OpenSearchContext = createContext<(() => void) | null>(null);

/** A plain left click: the one a router should take over. Middle, Ctrl, Cmd, Shift and Alt clicks keep the browser's own (a new tab or window). */
const isPlain = (e: MouseEvent) =>
  e.button === 0 && !e.defaultPrevented && !(e.metaKey || e.ctrlKey || e.shiftKey || e.altKey);

/** Arrow keys move focus between the rail's links; Home and End jump to its ends. */
function arrows(e: KeyboardEvent<HTMLElement>) {
  const items = [...e.currentTarget.querySelectorAll<HTMLElement>('a[href]')];
  const i = items.indexOf(document.activeElement as HTMLElement);
  const to =
    e.key === 'ArrowDown'
      ? (i + 1) % items.length
      : e.key === 'ArrowUp'
        ? (i - 1 + items.length) % items.length
        : e.key === 'Home'
          ? 0
          : e.key === 'End'
            ? items.length - 1
            : -1;
  if (i < 0 || to < 0) return;
  e.preventDefault();
  items[to]!.focus();
}

/** Tab and Shift Tab loop inside the open phone menu, so focus never reaches the page behind it. */
function trap(e: KeyboardEvent<HTMLElement>) {
  if (e.key !== 'Tab') return;
  const links = [...e.currentTarget.querySelectorAll<HTMLElement>('a[href]')];
  const first = links[0];
  const last = links[links.length - 1];
  const here = document.activeElement;
  if (!first || !last) return;
  if (e.shiftKey && here === first) {
    e.preventDefault();
    last.focus();
  } else if (!e.shiftKey && here === last) {
    e.preventDefault();
    first.focus();
  }
}

/**
 * What is open over the page: the phone menu and the search. Ctrl or Cmd K toggles the search from anywhere (and
 * the menu never sits under it); Esc closes the menu; whatever closes one, focus goes back to the control that opened it.
 */
function useOverlays(hasSearch: boolean, at: string | undefined) {
  const [menu, setMenu] = useState(false);
  const [search, setSearch] = useState(false);
  const menuRef = useRef<HTMLButtonElement>(null);
  const searchRef = useRef<HTMLButtonElement>(null);
  const was = useRef({ menu: false, search: false });
  useEffect(() => {
    const onKey = (e: globalThis.KeyboardEvent) => {
      if (hasSearch && (e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setSearch((open) => !open);
        setMenu(false);
      } else if (e.key === 'Escape' && !e.defaultPrevented) setMenu(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [hasSearch]);
  useEffect(() => {
    setMenu(false);
    setSearch(false); // a Back or Forward must not leave either open over the new page
  }, [at]);
  useEffect(() => {
    if (was.current.search && !search) searchRef.current?.focus();
    else if (was.current.menu && !menu && !search) menuRef.current?.focus();
    if (menu && !was.current.menu)
      document.querySelector<HTMLElement>('.v2-rail a[href]')?.focus({ preventScroll: true });
    was.current = { menu, search };
  }, [menu, search]);
  const go = useContext(NavigateContext);
  const pick = (to: string) => {
    setSearch(false);
    // A section of this page: jump once the search has closed and handed focus back.
    if (to.startsWith('#')) window.setTimeout(() => jumpTo(to.slice(1)), 0);
    else go(to, { replace: to === at });
  };
  return { menu, setMenu, search, setSearch, menuRef, searchRef, pick };
}

/** The rail: one link per section the login may open, and the way out to the desk; arrows move along it. */
function Rail({
  nav,
  menu,
  inert,
  at,
  onGo,
  pinned,
  onPin,
}: {
  nav: NavItem[];
  menu: boolean;
  inert: boolean;
  /** A wide screen keeps the rail open with its names only while pinned; unpinned it slides out on hover (review row 23). */
  pinned: boolean;
  onPin: () => void;
  /** The address now showing: a click on the link to it replaces the history entry instead of adding one. */
  at?: string;
  onGo: () => void;
}) {
  const { t } = useTranslation();
  return (
    <div
      className="v2-rail-col"
      inert={inert}
      role={menu ? 'dialog' : undefined}
      aria-modal={menu ? true : undefined}
      aria-label={menu ? t('analytics.menu') : undefined}
    >
      <nav
        className="v2-rail"
        aria-label={t('analytics.menu')}
        onKeyDown={(e) => (menu && e.key === 'Tab' ? trap(e) : arrows(e))}
      >
        {nav
          .filter((item) => !item.under)
          .map((item) => {
            const subs = nav.filter((sub) => sub.under === item.id);
            const link = (one: NavItem) => <RailLink key={one.id} item={one} at={at} onGo={onGo} />;
            return subs.length === 0 ? (
              link(item)
            ) : (
              <div
                key={item.id}
                className="v2-rail-group"
                data-current={subs.some((sub) => sub.current) || undefined}
              >
                {link(item)}
                <div className="v2-rail-sub">{subs.map(link)}</div>
              </div>
            );
          })}
        <PinButton pinned={pinned} onPin={onPin} />
      </nav>
    </div>
  );
}

/** One link of the rail or top menu; every click goes through the app's router. */
function RailLink({ item, at, onGo }: { item: NavItem; at?: string; onGo: () => void }) {
  const navigate = useContext(NavigateContext);
  return (
    <a
      href={item.href}
      aria-current={item.current ? 'page' : undefined}
      data-end={item.end || undefined}
      onClick={(e) => {
        if (!isPlain(e)) return;
        e.preventDefault();
        // A mouse click lets the rail slide back in; a keyboard press keeps focus where it is.
        if (e.detail > 0) e.currentTarget.blur();
        onGo();
        navigate(item.href, { replace: item.href === at });
      }}
    >
      <Icon name={item.icon} size={18} />
      <span className="v2-rail-label">{item.label}</span>
    </a>
  );
}

/** The rail's foot on a wide screen: keep the menu open, or let it slide in again. */
function PinButton({ pinned, onPin }: { pinned: boolean; onPin: () => void }) {
  const { t } = useTranslation();
  const label = t(pinned ? 'review.rail.collapse' : 'review.rail.expand');
  return (
    <button
      type="button"
      className="v2-rail-pin"
      aria-pressed={pinned}
      aria-label={label}
      title={label}
      onClick={(e) => {
        if (e.detail > 0) e.currentTarget.blur();
        onPin();
      }}
    >
      <Icon name="chevronRight" size={16} />
    </button>
  );
}

const PIN_KEY = 'uptimo.rail.pinned';

/**
 * Whether a wide screen keeps the rail open (Bhaven's review row 23). It used to stay open on any screen 1280 px or
 * wider, so in a full Chrome window it never slid out or in, while a narrower window (Claude's browser pane) did. Now
 * it slides on hover everywhere unless the person pins it open; the choice stays in this browser.
 */
function usePinned(): [boolean, () => void] {
  const [pinned, setPinned] = useState(() => {
    try {
      return typeof localStorage !== 'undefined' && localStorage.getItem(PIN_KEY) === '1';
    } catch {
      return false;
    }
  });
  const toggle = () =>
    setPinned((was) => {
      try {
        localStorage.setItem(PIN_KEY, was ? '0' : '1');
      } catch {
        // a private window keeps the choice for this page only
      }
      return !was;
    });
  return [pinned, toggle];
}

const remeasure = (e: TransitionEvent) =>
  e.target === e.currentTarget && window.dispatchEvent(new Event('resize'));

export type ShellProps = {
  nav: NavItem[];
  title: string;
  /** The plant's name, printed beside the title. */
  plant?: string;
  /** The pages the search can open; with none the header has no search. */
  search?: readonly PaletteEntry[];
  /** Asks the plant for the machines, tickets and people that match what is typed; without it the search lists pages only. */
  find?: PaletteFind;
  /** The address now showing (path and query): a change closes the menu and the search, and the link to it replaces the entry. */
  at?: string;
  alerts?: number;
  onAlerts?: () => void;
  /** Pages the header links to beside the search: the Data checklist's pill and the Guide's "?" (ADR 0072 decision 5). */
  links?: readonly HeaderLink[];
  /** The signed-in person's profile control at the header's right (review row 21); the app draws it. */
  account?: ReactNode;
  drawer?: DrawerSpec | null;
  children: ReactNode;
};

/**
 * The v2 app frame: an icon rail that opens on hover with the section names (every link goes through the app's router,
 * so no click reloads the page), a sticky glass header (title, plant, search, the header links, alerts), the page at full width, and the
 * detail (the `drawer` spec), which opens as a full page over the page under the header (ADR 0170). With `search`, the header's search opens the
 * palette over those entries.
 */
export function Shell({
  nav,
  title,
  plant,
  search,
  find,
  at,
  alerts = 0,
  onAlerts,
  links,
  account,
  drawer = null,
  children,
}: ShellProps) {
  const go = useContext(NavigateContext);
  const [pinned, togglePin] = usePinned();
  const ui = useOverlays(search !== undefined, at);
  const { covered } = useDrawerFrame(drawer !== null);
  const index = usePageIndex(search);
  return (
    <div
      className="v2-app v2-frame"
      data-drawer={drawer !== null}
      data-menu={ui.menu}
      data-rail={pinned ? 'pinned' : 'slim'}
      onTransitionEnd={remeasure}
    >
      <Rail
        nav={nav}
        menu={ui.menu}
        inert={covered || ui.search}
        onGo={() => ui.setMenu(false)}
        {...{ at, pinned, onPin: togglePin }}
      />
      {ui.menu ? <ScrimButton onClose={() => ui.setMenu(false)} /> : null}
      <div className="v2-main" inert={covered || ui.search || ui.menu}>
        <Header
          title={title}
          plant={plant}
          alerts={alerts}
          links={links}
          menu={ui.menu}
          menuRef={ui.menuRef}
          searchRef={ui.searchRef}
          onMenu={() => ui.setMenu((m) => !m)}
          onSearch={search ? () => ui.setSearch(true) : undefined}
          onAlerts={onAlerts}
          onGo={(to) => go(to, { replace: to === at })}
          account={account}
        />
        <Body index={index} covered={drawer !== null} onSearch={search ? ui.setSearch : null}>
          <PageHead title={title} plant={plant} />
          {children}
        </Body>
      </div>
      <Drawer drawer={drawer} />
      <Search ui={ui} entries={index.entries} find={find} />
    </div>
  );
}

/** The search palette while it is open: the app's pages and this page's sections. */
function Search({
  ui,
  entries,
  find,
}: {
  ui: ReturnType<typeof useOverlays>;
  entries?: readonly PaletteEntry[];
  find?: PaletteFind;
}) {
  return ui.search && entries ? (
    <Palette entries={entries} find={find} onClose={() => ui.setSearch(false)} onPick={ui.pick} />
  ) : null;
}

/** The page's own index (ADR 0061, ADR 0080): its sections, and the search's entries with the sections added. */
function usePageIndex(search: readonly PaletteEntry[] | undefined) {
  const { t } = useTranslation();
  const content = useRef<HTMLElement>(null);
  const sections = useSections(
    content,
    typeof window !== 'undefined' && fixedZone(window.location.pathname),
  );
  const entries = search && withSections(search, sections, t('ashell.onPage.title'));
  return { content, sections, entries };
}

/**
 * The page. ADR 0080: no "On this page" rail or jump menu any more (Nimish, staging, 13 Dec); a page's sections stay
 * in the search, so typing a section's name still jumps there, and a pasted `#section` link still lands on it.
 */
function Body({
  index,
  covered,
  onSearch,
  children,
}: {
  index: ReturnType<typeof usePageIndex>;
  /** A detail is open over the page (ADR 0170): the page stays mounted and scrolled, out of reach until it closes. */
  covered: boolean;
  /** Opens the search, for a box inside the page; null where the shell has none. */
  onSearch: ((open: boolean) => void) | null;
  children: ReactNode;
}) {
  return (
    <div className="v2-body">
      <main className="v2-content" ref={index.content} inert={covered}>
        <OpenSearchContext.Provider value={onSearch ? () => onSearch(true) : null}>
          {children}
        </OpenSearchContext.Provider>
      </main>
    </div>
  );
}

/**
 * The page's name at the top of the page on a wide screen, where the header row is the top menu (ADR 0230). The
 * header's own title stays the page's heading, so this copy is drawn from attributes: the page's text (search, copy,
 * tests) holds the name once.
 */
function PageHead({ title, plant }: { title: string; plant?: string }) {
  return (
    <div
      className="v2-page-head"
      aria-hidden="true"
      data-title={title}
      data-plant={plant || undefined}
    />
  );
}

/** The search's entries, then this page's sections (typing "Repeat offenders" jumps there), each hinted "On this page". */
const withSections = (
  search: readonly PaletteEntry[],
  sections: PageSection[],
  hint: string,
): PaletteEntry[] => [
  ...search,
  ...sections.map((s) => ({ to: `#${s.id}`, text: s.title, hint, match: s.title })),
];

/** On a phone, the page under the open menu is a button that closes it. */
function ScrimButton({ onClose }: { onClose: () => void }) {
  const { t } = useTranslation();
  return (
    <button
      type="button"
      className="v2-scrim"
      tabIndex={-1}
      aria-label={t('ashell.menu.close')}
      onClick={onClose}
    />
  );
}
