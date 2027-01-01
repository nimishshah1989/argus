import { useEffect, useLayoutEffect, useRef, useState, type RefObject } from 'react';

/**
 * Where the reader was on a page, kept per browser history entry (Bhaven's review row 40, ADR 0206). A table's search,
 * chip, sort, how far it was scrolled, an opened "All the numbers": all come back when Back returns to the entry that
 * held them, and a fresh visit to the same page (a new entry) starts clean. The store is the tab's sessionStorage, so
 * nothing leaves the browser and a closed tab forgets it.
 */

const PREFIX = 'place';

/**
 * The history entry the page is drawn in: its place in the tab's history (react-router's `idx`, which a replaced
 * address keeps) and its path. A new visit that lands on a place discards what was kept from there on (`forgetFrom`).
 */
export function entryKey(): string {
  if (typeof window === 'undefined') return '-';
  const state = window.history.state as { idx?: unknown } | null;
  const idx = typeof state?.idx === 'number' ? state.idx : 0;
  return `${idx}:${window.location.pathname}`;
}

const storeKey = (entry: string, slot: string) => `${PREFIX}:${entry}:${slot}`;

/** A new visit at history place `idx`: whatever was kept for that place and later ones belongs to a lost future. */
export function forgetFrom(idx: number): void {
  if (typeof sessionStorage === 'undefined') return;
  try {
    const gone: string[] = [];
    for (let i = 0; i < sessionStorage.length; i++) {
      const key = sessionStorage.key(i) ?? '';
      const at = key.startsWith(`${PREFIX}:`) ? Number(key.split(':')[1]) : Number.NaN;
      if (at >= idx) gone.push(key);
    }
    gone.forEach((key) => sessionStorage.removeItem(key));
  } catch {
    // Nothing kept to forget.
  }
}

export function readPlace<T>(entry: string, slot: string): T | undefined {
  if (typeof sessionStorage === 'undefined') return undefined;
  try {
    const raw = sessionStorage.getItem(storeKey(entry, slot));
    return raw === null ? undefined : (JSON.parse(raw) as T);
  } catch {
    return undefined;
  }
}

export function writePlace(entry: string, slot: string, value: unknown): void {
  if (typeof sessionStorage === 'undefined') return;
  try {
    sessionStorage.setItem(storeKey(entry, slot), JSON.stringify(value));
  } catch {
    // A full or blocked store only means the place is not kept.
  }
}

/** The history entry this component was first drawn in; later writes go there even after the address moves on. */
function useEntry(): string {
  const [entry] = useState(entryKey);
  return entry;
}

/**
 * `useState` that the history entry keeps: Back to this entry draws the last value again. `slot` names the value on
 * the page (a table's title, a section's label); null keeps nothing (plain `useState`), for a control with no name
 * that would be shared. `revive` adjusts a kept value before use (a server-paged list starts again at its first page).
 */
export function useKeptState<T>(
  initial: T | (() => T),
  slot: string | null,
  revive?: (kept: T) => T,
): [T, (next: T | ((was: T) => T)) => void] {
  const entry = useEntry();
  const [value, setValue] = useState<T>(() => {
    const kept = slot === null ? undefined : readPlace<T>(entry, slot);
    if (kept !== undefined) return revive ? revive(kept) : kept;
    return typeof initial === 'function' ? (initial as () => T)() : initial;
  });
  const first = useRef(true);
  useEffect(() => {
    // The first draw only reads; writing it would keep a default nobody chose.
    if (first.current) {
      first.current = false;
      return;
    }
    if (slot !== null) writePlace(entry, slot, value);
  }, [entry, slot, value]);
  return [value, setValue];
}

/**
 * How far a box (a table's own scroll area) was scrolled, kept like `useKeptState` under `slot`: put back once its
 * rows are drawn (`ready`), then followed as the reader scrolls.
 */
export function useKeptScrollTop(
  box: RefObject<HTMLElement | null>,
  slot: string | null,
  ready: boolean,
): void {
  const own = `${slot}:top`;
  const entry = useEntry();
  const done = useRef(false);
  useLayoutEffect(() => {
    const node = box.current;
    if (!node || done.current || !ready || slot === null) return;
    done.current = true;
    const top = readPlace<number>(entry, own);
    if (top) node.scrollTop = top;
  });
  useEffect(() => {
    const node = box.current;
    if (!node || slot === null) return;
    let frame = 0;
    const onScroll = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => writePlace(entry, own, node.scrollTop));
    };
    node.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      cancelAnimationFrame(frame);
      node.removeEventListener('scroll', onScroll);
    };
  }, [box, entry, own, slot, ready]);
}
