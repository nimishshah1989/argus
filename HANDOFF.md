# HANDOFF

_Overwritten at the end of every session. Keep under 30 lines. Facts only._

**Updated:** 2026-12-22 · **By:** project thread "Tidy the annual report layout" · **Branch:** claude/project-thread-henhin

## This PR: bar lists keep off the card edges, figures beside the bar

- Nimish (screenshot, /analytics/reports?screen=annual-report): month bars touched the card's edges and each
  "h · breakdowns" figure sat on its own line under the bar, doubling the height.
- Cause 1: the annual report's three bar cards and heat-matrix RowTotals were bare `.v2-card` (no `.v2-pad`).
  Now `v2-card v2-pad`.
- Cause 2 (kit, ranked-bars.css): rows were a 2-column grid with the figures forced to column 2 of a second line.
  Now the list is a 3-column grid (label fit-content(33%), bar, figures max-content) and rows use subgrid, so bars
  line up. Narrow card (container < 560 px): old two-line layout. Phone (< 560 px): one column, as before.
- Test: apps/web/src/ui/v2/ranked-bars-edges.test.ts (new). Before/after: /mnt/project-files/annual-report-edges/.

## Next

- Machines chart: top five and the tail under "Show" are two lists; both use `data-even` (fixed 1:3:1 columns) and
  one scale (the costliest machine), so they line up. Test: annual-report/machines-tail.test.ts.
- Sandbox: tools/answer-key, pii, pseudonymise, no-utility-guess tests need private data (fail on main too).
