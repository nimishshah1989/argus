/**
 * The page each history entry showed, kept so a detail page's Back can say where it goes (Bhaven's video, 30 Dec: a
 * ticket opened from the Breakdown log said "Open tickets" and went to the Desk). PlaceKeeper writes an entry's stop
 * as the reader leaves it; Back reads the stop one place behind. Kept in the tab's sessionStorage, like the kept place
 * (ADR 0206), so nothing leaves the browser and a closed tab forgets it.
 */

const PREFIX = 'trail';

/** A page left behind: its address and the name its header showed. */
export type TrailStop = { path: string; name: string };

/** The tab's own history place, as react-router writes it (0 when the page was opened afresh). */
export function historyIdx(): number {
  if (typeof window === 'undefined') return 0;
  const state = window.history.state as { idx?: unknown } | null;
  return typeof state?.idx === 'number' ? state.idx : 0;
}

/** The page's own name as its header shows it (the shell's one `h1`), or '' while none is drawn. */
export function shownPageName(): string {
  if (typeof document === 'undefined') return '';
  const h1 = document.querySelector('h1.v2-title') ?? document.querySelector('h1');
  return h1?.textContent?.replace(/\s+/g, ' ').trim() ?? '';
}

export function recordStop(idx: number, stop: TrailStop): void {
  if (typeof sessionStorage === 'undefined' || stop.path === '') return;
  try {
    sessionStorage.setItem(`${PREFIX}:${idx}`, JSON.stringify(stop));
  } catch {
    // A full or blocked store only means Back says less.
  }
}

export function stopAt(idx: number): TrailStop | undefined {
  if (typeof sessionStorage === 'undefined' || idx < 0) return undefined;
  try {
    const raw = sessionStorage.getItem(`${PREFIX}:${idx}`);
    const stop = raw === null ? null : (JSON.parse(raw) as Partial<TrailStop>);
    return typeof stop?.path === 'string' && typeof stop.name === 'string'
      ? { path: stop.path, name: stop.name }
      : undefined;
  } catch {
    return undefined;
  }
}

/** A document opened afresh starts its history count again: no stop kept before it can be told apart. */
export function forgetTrail(): void {
  if (typeof sessionStorage === 'undefined') return;
  try {
    const gone: string[] = [];
    for (let i = 0; i < sessionStorage.length; i++) {
      const key = sessionStorage.key(i) ?? '';
      if (key.startsWith(`${PREFIX}:`)) gone.push(key);
    }
    gone.forEach((key) => sessionStorage.removeItem(key));
  } catch {
    // Nothing kept to forget.
  }
}

/** Where Back goes from this page, and what it is called. */
export type WayBack =
  /** The page this one was opened from: Back is the browser's Back, so that page keeps its filters and scroll. */
  | { kind: 'history'; to: string; label: string }
  /** Nothing of this app behind it (opened from a link or typed): the page's own home list. */
  | { kind: 'home'; to: string; label: string };

/**
 * The way back from a detail page at history place `idx`. `names` gives a page a clearer name than its header's (the
 * Desk's Open tab is headed "Open"; as a place to go back to it is "Open tickets"). `fallback` names a page whose
 * header was not drawn yet when it was left.
 */
export function wayBack(
  idx: number,
  home: { to: string; label: string },
  fallback: string,
  names: Readonly<Record<string, string>> = {},
): WayBack {
  if (idx <= 0) return { kind: 'home', ...home };
  const stop = stopAt(idx - 1);
  if (!stop) return { kind: 'history', to: home.to, label: fallback };
  const pathname = stop.path.split(/[?#]/)[0] ?? '';
  return { kind: 'history', to: stop.path, label: names[pathname] ?? (stop.name || fallback) };
}

/**
 * Whether the reader has pressed or typed anything on this history entry yet. PlaceKeeper clears it on every new entry
 * and sets it on the first press or key, so a drawer that opens before any input came with the page from a link (the
 * Action Center's "Open Team Focus", Settings' "Add machine"), not from something pressed on the page under it.
 */
let pressed = false;
export const notePress = (): void => {
  pressed = true;
};
export const newEntry = (): void => {
  pressed = false;
};
export const pressedOnEntry = (): boolean => pressed;

/** A page's place without its drawer: its path and the screen it shows (`?screen=` on the analytics pages). */
const placeOf = (path: string): string => {
  const [pathname = '', query = ''] = path.split('#')[0]!.split('?');
  const screen = new URLSearchParams(query).get('screen');
  return screen ? `${pathname}?screen=${screen}` : pathname;
};

/**
 * The page a drawer at history place `idx` (showing `here`) was opened from, when it is another page: Back then goes
 * there rather than to the screen under the drawer (link check, 30 Dec). Undefined when the page behind is this same
 * screen or the list the drawer's item belongs to, or nothing of the app is behind it.
 */
export function cameFrom(idx: number, here: string): TrailStop | undefined {
  if (idx <= 0) return undefined;
  const stop = stopAt(idx - 1);
  if (!stop) return undefined;
  const [left, now] = [placeOf(stop.path), placeOf(here)];
  // The same screen, or a list and its own item beside it (`/desk` and `/desk/<ticket>`): the drawer closes onto it.
  return left === now || now.startsWith(`${left}/`) ? undefined : stop;
}
