# HANDOFF

_Overwritten at the end of every session. Keep under 30 lines. Facts only._

**Updated:** 2026-12-21 · **By:** project thread "Make every page load under a second" · **Branch:** claude/project-thread-p8zmn9

## This PR: charts redraw only when their width changes (speed, part 7, plan/ branch)

- apps/web/src/ui/chart/use-chart.ts (protected; Nimish's standing yes for speed plan/ branches, 21 Dec 08:23Z): new `widthGate(box, redraw)`; the window 'resize' and the ResizeObserver both go through it, so a resize the chart's box did not feel redraws nothing.
- Why: opening "See the rows" on the breakdown pages fires a window resize (drawer.tsx under reduced motion, shell.tsx after its transition). The full-page drawer covers the page and no chart changes width, but every chart did resize + setOption(notMerge). Production build, gallery stubs, 1440 px: rows painted 0.8-1.1 s -> 0.5-0.75 s.
- Test: `apps/web/src/ui/chart/width-gate.test.ts`.

## Done before (same thread)

- PR 1050 no engine runs in API reads; PR 1040 figures reply cache + ETag; PR 1042 lazy pages (main 383 -> 168 KB gz); PR 1044 drill by primary key + daily warm keeps priorDate.

## Next

- Whole-plant loads still in requests: report PDF/workbook/audit pack (~1.2 s). Phone Lighthouse: Today 72, Breakdowns 77, Floor 82 (targets Floor 90, others 80). RDS db.t4g.micro 86 MB free (Nimish's call). Re-measure 22 Dec 11:30 IST (scheduled).
