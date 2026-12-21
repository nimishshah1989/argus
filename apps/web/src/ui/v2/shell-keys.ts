import {
  createContext,
  useContext,
  useEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type MouseEvent,
} from 'react';
import { jumpTo } from './on-this-page.js';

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
export const isPlain = (e: MouseEvent) =>
  e.button === 0 && !e.defaultPrevented && !(e.metaKey || e.ctrlKey || e.shiftKey || e.altKey);

/** Arrow keys move focus between the rail's links; Home and End jump to its ends. */
export function arrows(e: KeyboardEvent<HTMLElement>) {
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
export function trap(e: KeyboardEvent<HTMLElement>) {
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
export function useOverlays(hasSearch: boolean, at: string | undefined) {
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
