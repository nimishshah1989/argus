/**
 * A tab row that scrolls sideways (a phone, rhythm.css 2) keeps its chosen tab in view: "SAP files" showed as "S",
 * and tabs past the edge could not be seen at all (29 Dec sweep). Nothing moves on a screen where the row fits.
 */
const CHOSEN = ':is([aria-pressed="true"], [aria-current="page"], [aria-selected="true"])';
const EDGE = 16;
/** The tab each row last brought into view: a row the person scrolled by hand is left alone until the choice moves. */
const shown = new WeakMap<HTMLElement, HTMLElement>();

function reveal(): void {
  for (const row of document.querySelectorAll<HTMLElement>('.v2-segmented')) {
    if (row.scrollWidth <= row.clientWidth) continue;
    const tab = row.querySelector<HTMLElement>(CHOSEN);
    if (!tab || shown.get(row) === tab) continue;
    shown.set(row, tab);
    const box = row.getBoundingClientRect();
    const own = tab.getBoundingClientRect();
    if (own.left < box.left) row.scrollLeft -= box.left - own.left + EDGE;
    else if (own.right > box.right) row.scrollLeft += own.right - box.right + EDGE;
  }
}

let queued = false;
function soon(): void {
  if (queued) return;
  queued = true;
  requestAnimationFrame(() => {
    queued = false;
    reveal();
  });
}

if (typeof MutationObserver !== 'undefined' && typeof document !== 'undefined') {
  new MutationObserver(soon).observe(document.documentElement, {
    subtree: true,
    childList: true,
    attributes: true,
    attributeFilter: ['aria-pressed', 'aria-current', 'aria-selected'],
  });
}
