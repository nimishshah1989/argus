/** The bars that stay at the top while the page scrolls: the page header and the page's tab row. */
const STICKY = '.v2-header, .v2-page-tabs';

/**
 * Scrolls a list to the top of the visible page: just below the sticky header and tab row, so its heading and first
 * rows are not hidden under them (Bhaven PM2, demo check 22 Dec). The gap below the bars is the card's own padding.
 */
export function scrollBelowBars(el: HTMLElement | null): void {
  if (!el) return;
  const bars = Array.from(document.querySelectorAll<HTMLElement>(STICKY));
  const covered = bars.reduce((low, bar) => Math.max(low, bar.getBoundingClientRect().bottom), 0);
  const gap = Number.parseFloat(getComputedStyle(el).scrollMarginTop) || 0;
  const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  const top = window.scrollY + el.getBoundingClientRect().top - covered - gap;
  window.scrollTo({ top: Math.max(0, top), behavior: reduce ? 'auto' : 'smooth' });
}
