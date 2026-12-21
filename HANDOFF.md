# HANDOFF

_Overwritten at the end of every session. Keep under 30 lines. Facts only._

**Updated:** 2026-12-21 · **By:** project thread "Fix tables, menu and desktop layouts" · **Branch:** claude/project-thread-0c19og

## This PR: kit-wide table layout (issue 1045, part 1 of 5)

- `ui/v2/table-rhythm.ts` `columnWidths`: text columns whose values are all codes (<= 14 chars) get `data-short` (one line); free text (`prose`, or values averaging >= 24 chars) gets `data-wide` (32%, min 18rem). Only string sort values count, so server-sorted tables (placeholder sorts) mark only `prose` columns.
- `ui/v2/elevate.css` "Table layout": body-size cells, column lines, number headings put the sort mark first so the word ends over the digits, short headings never wrap, refs/chips/pills never wrap, "See the rows" button keeps a gap.
- `TableBar` takes `end`; `PagedTable` puts `extra` (Breakdown log's Add + Excel) there instead of a row on the table's top line.
- Mockups and live before-shots: /mnt/project-files/layout-proposal/.

## Next (Nimish approved, card option "keep 7 menu items")

1. Fixed top menu: Today, Breakdowns, Machines (register, map, footprint/energy/cell moves, Spares), PM, Team, Reports (+ Park), Chat; Desk button right; phone keeps a menu button. shell.tsx/shell.css are protected: needs a plan/ seed + ADR.
2. Desk full width on desktop (queues side by side). 3. Chat two-pane. 4. Floor top tabs + side-by-side. Phone views unchanged.
