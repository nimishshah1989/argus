/**
 * A wide table that misses the card by a few pixels drew its pinned row button over its last column ("Score 5▏",
 * a heading cut to "C"): the row scrolled sideways for 11 px nobody would think to scroll (29 Dec sweep). Such a
 * table is marked `data-tight` and its cells pad less (rhythm.css 33) so it fits. A table far too wide still scrolls
 * under the pinned button, as before.
 */
const SLACK = 96;

function fit(): void {
  for (const table of document.querySelectorAll<HTMLTableElement>(
    'table.v2-table:not([data-tight])',
  )) {
    const box = table.parentElement;
    if (!box) continue;
    const over = box.scrollWidth - box.clientWidth;
    if (over > 0 && over <= SLACK) table.dataset.tight = '';
  }
}

let queued = false;
function soon(): void {
  if (queued) return;
  queued = true;
  requestAnimationFrame(() => {
    queued = false;
    fit();
  });
}

if (typeof MutationObserver !== 'undefined' && typeof document !== 'undefined') {
  new MutationObserver(soon).observe(document.documentElement, { subtree: true, childList: true });
  // A new width starts over: a table that fits now loses the mark, one that no longer fits gets it.
  window.addEventListener('resize', () => {
    for (const table of document.querySelectorAll<HTMLElement>('table.v2-table[data-tight]'))
      delete table.dataset.tight;
    soon();
  });
}
