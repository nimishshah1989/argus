/**
 * A wide table that misses the card by a few pixels drew its pinned row button over its last column ("Score 5▏",
 * a heading cut to "C"): the row scrolled sideways for 11 px nobody would think to scroll (29 Dec sweep). Such a
 * table is marked `data-tight` and its cells pad less (rhythm.css 33) so it fits. A table far too wide still scrolls
 * under the pinned button, as before.
 */
const SLACK = 96;

/**
 * On a phone the pinned row buttons sat over the row's own name ("Shift 2 · crosses mi", "Air compressor preventi…",
 * 29 Dec sweep). The first text column is told how much room it has left of the buttons (`--v2-room`) and wraps
 * inside it (rhythm.css 34); the columns after it still scroll under the buttons.
 */
function room(table: HTMLTableElement): void {
  const row = table.tBodies[0]?.rows[0];
  const pin = row?.querySelector<HTMLElement>(':scope > .v2-row-action');
  if (!row || !pin || window.innerWidth > 760) return;
  const cells = [...row.cells];
  const first = cells.findIndex(
    (cell) => cell !== pin && !cell.querySelector('input[type=checkbox]'),
  );
  const cell = cells[first];
  if (!cell) return;
  const pinLeft = pin.getBoundingClientRect().left;
  const box = cell.getBoundingClientRect();
  const space = Math.floor(pinLeft - box.left - 8);
  if (box.right <= pinLeft || space < 96) return;
  table.dataset.room = String(first + 1);
  table.style.setProperty('--v2-room', `${space}px`);
}

function fit(): void {
  for (const table of document.querySelectorAll<HTMLTableElement>(
    'table.v2-table:not([data-tight])',
  )) {
    const box = table.parentElement;
    if (!box) continue;
    const over = box.scrollWidth - box.clientWidth;
    if (over > 0 && over <= SLACK) table.dataset.tight = '';
  }
  for (const table of document.querySelectorAll<HTMLTableElement>(
    'table.v2-table:not([data-room])',
  ))
    room(table);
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
    for (const table of document.querySelectorAll<HTMLElement>(
      'table.v2-table:is([data-tight], [data-room])',
    )) {
      delete table.dataset.tight;
      delete table.dataset.room;
    }
    soon();
  });
}
