import { useRef } from 'react';
import { cameFrom, historyIdx, pressedOnEntry } from './page-trail.js';

/** Where the drawer's Back goes when it did not open on its own screen: that page's name, and a step back to it. */
export type WayBack = { name?: string; go?: () => void };

const goBack = (): void => window.history.back();

/**
 * A drawer that came with the page from a link on another page, before anything was pressed on it, returns to that
 * page (ADR 0396 amendment). Worked out once each time the drawer opens, so a press inside it changes nothing.
 */
export function useWayBack(open: boolean): WayBack {
  const seen = useRef<{ open: boolean; way: WayBack }>({ open: false, way: {} });
  if (seen.current.open !== open) {
    const stop =
      open && typeof window !== 'undefined' && !pressedOnEntry()
        ? cameFrom(historyIdx(), `${window.location.pathname}${window.location.search}`)
        : undefined;
    seen.current = { open, way: stop ? { name: stop.name || undefined, go: goBack } : {} };
  }
  return seen.current.way;
}
