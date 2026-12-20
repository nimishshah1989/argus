import { useEffect, useRef } from 'react';
import { useLocation, useNavigationType } from 'react-router-dom';
import { entryKey, forgetFrom, readPlace, writePlace } from './kept-place.js';

const PAGE = 'page-y';
/** How long a returning page may take to grow tall enough for its old scroll position (its data is loading). */
const PATIENCE_MS = 4000;

/** The tab's own history place, as react-router writes it. */
const historyIdx = () => {
  const state = window.history.state as { idx?: unknown } | null;
  return typeof state?.idx === 'number' ? state.idx : 0;
};

/** Whether this document was opened afresh (a typed address, a link from outside), not reloaded or reached by Back. */
const openedAfresh = () => {
  const entry = performance.getEntriesByType?.('navigation')[0] as
    PerformanceNavigationTiming | undefined;
  return entry?.type === 'navigate';
};

/** Scrolls back to `y` once the page is tall enough, giving up after a while or as soon as the reader scrolls. */
function restoreY(y: number): () => void {
  const start = performance.now();
  let frame = 0;
  let stopped = false;
  const stop = () => {
    stopped = true;
    cancelAnimationFrame(frame);
  };
  const tryIt = () => {
    if (stopped) return;
    const room = document.documentElement.scrollHeight - window.innerHeight;
    if (room >= y) {
      window.scrollTo(0, y);
      return;
    }
    if (performance.now() - start > PATIENCE_MS) return;
    frame = requestAnimationFrame(tryIt);
  };
  tryIt();
  window.addEventListener('wheel', stop, { once: true, passive: true });
  window.addEventListener('touchstart', stop, { once: true, passive: true });
  return () => {
    stop();
    window.removeEventListener('wheel', stop);
    window.removeEventListener('touchstart', stop);
  };
}

/**
 * Keeps the reader's place across the tab's history (Bhaven's review row 40, ADR 0206). Back or Forward to a page
 * scrolls it to where it was, once its content is there; a new visit starts at the top of a clean page and forgets
 * what was kept for the history it replaces. Drawn once, inside the router, before the routes.
 */
export function PlaceKeeper() {
  const { key, pathname } = useLocation();
  const how = useNavigationType();
  const seen = useRef('');
  // Before the routes draw: a new visit must not find the lost future's tables (render runs before their state reads).
  if (seen.current !== key) {
    // The tab's history count starts again in a document opened afresh, so nothing kept before it can be told apart.
    if (seen.current === '' && openedAfresh()) forgetFrom(0);
    seen.current = key;
    if (how === 'PUSH') forgetFrom(historyIdx());
  }
  useEffect(() => {
    window.history.scrollRestoration = 'manual';
  }, []);
  useEffect(() => {
    if (how !== 'POP') return;
    const y = readPlace<number>(entryKey(), PAGE);
    return y ? restoreY(y) : undefined;
  }, [key, how]);
  useEffect(() => {
    const entry = entryKey();
    let frame = 0;
    const onScroll = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => writePlace(entry, PAGE, window.scrollY));
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener('scroll', onScroll);
    };
  }, [key, pathname]);
  return null;
}
