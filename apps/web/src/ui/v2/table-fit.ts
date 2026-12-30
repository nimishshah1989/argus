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
  if (!row || !pin || window.innerWidth > 760 || table.hasAttribute('data-cards')) return;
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

/** A cell whose words take three lines or more. */
function threeLines(cell: HTMLElement | undefined): boolean {
  if (!cell) return false;
  const range = document.createRange();
  range.selectNodeContents(cell);
  return new Set([...range.getClientRects()].map((rect) => Math.round(rect.top))).size >= 3;
}

const KEEP = '9rem';

const PLAIN = 'td:not([data-wide], [data-short], [data-tight], .v2-num-cell, .v2-row-action)';

/**
 * Beside a long text column (`data-wide`, the problem line) a short label column gave up its room and broke
 * "Vertical machining centre" onto three lines (30 Dec sweep). A label column that runs to three lines keeps 9rem
 * (its heading's min-width); the long column wraps instead.
 */
/** The headings of the plain label columns whose words run to three lines in the first rows. */
function wrapped(rows: HTMLTableRowElement[], head: HTMLTableRowElement): HTMLElement[] {
  const first = rows[0];
  if (!first) return [];
  const cells = [...first.querySelectorAll<HTMLTableCellElement>(`:scope > ${PLAIN}`)];
  return cells
    .filter((cell) => rows.some((row) => threeLines(row.cells[cell.cellIndex])))
    .flatMap((cell) => head.cells[cell.cellIndex] ?? []);
}

function firstRows(table: HTMLTableElement): HTMLTableRowElement[] {
  const body = table.tBodies[0];
  return body ? [...body.rows].slice(0, 30) : [];
}

function keep(table: HTMLTableElement): void {
  const rows = firstRows(table);
  const head = table.tHead?.rows[0];
  const box = table.parentElement;
  if (!head || !box || window.innerWidth <= 760) return;
  if (!rows[0]?.querySelector(':scope > td[data-wide]')) return;
  table.dataset.kept = '';
  const fitted = box.scrollWidth <= box.clientWidth;
  const kept = wrapped(rows, head);
  for (const th of kept) th.style.minWidth = KEEP;
  // A table that fitted its card keeps fitting: the label column never starts a sideways scroll.
  if (fitted && box.scrollWidth > box.clientWidth) for (const th of kept) th.style.minWidth = '';
}

/**
 * A table far too wide scrolls under its pinned row buttons, and its last column ("Q1 avg") sat hidden there with
 * nothing to say more was to the right (30 Dec sweep). While columns are hidden past the buttons, the table is marked
 * `data-more` and the pinned column casts a shadow over them (rhythm.css 37); scrolled to the end, the shadow goes.
 */
function more(table: HTMLTableElement): void {
  const box = table.parentElement;
  if (!box) return;
  const hidden = box.scrollLeft + box.clientWidth < box.scrollWidth - 1;
  if (hidden) table.dataset.more = '';
  else delete table.dataset.more;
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
  for (const table of document.querySelectorAll<HTMLTableElement>(
    'table.v2-table:not([data-kept])',
  ))
    keep(table);
  for (const table of document.querySelectorAll<HTMLTableElement>('table.v2-table')) more(table);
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
  // A chart redraws its own nodes on every frame while it animates in: those changes never touch a table, and measuring
  // every table on each of them slowed a page of charts until they missed their ready mark (30 Dec gallery).
  const inChart = (record: MutationRecord): boolean =>
    record.target instanceof Element && record.target.closest('[data-chart-state], svg') !== null;
  new MutationObserver((records) => {
    if (!records.every(inChart)) soon();
  }).observe(document.documentElement, { subtree: true, childList: true });
  // A new width starts over: a table that fits now loses the mark, one that no longer fits gets it.
  // Scrolling a table sideways shows or clears its edge shadow (a scroll does not bubble, so listen while capturing).
  document.addEventListener(
    'scroll',
    (event) => {
      const table = (event.target as Element | null)?.querySelector?.(':scope > table.v2-table');
      if (table instanceof HTMLTableElement) more(table);
    },
    { capture: true, passive: true },
  );
  window.addEventListener('resize', () => {
    for (const table of document.querySelectorAll<HTMLElement>(
      'table.v2-table:is([data-tight], [data-room], [data-kept])',
    )) {
      delete table.dataset.tight;
      delete table.dataset.room;
      delete table.dataset.kept;
    }
    soon();
  });
}
