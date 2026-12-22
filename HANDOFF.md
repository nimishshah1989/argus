# HANDOFF

_Overwritten at the end of every session. Keep under 30 lines. Facts only._

**Updated:** 2026-12-22 · **By:** project thread "Fix blank scroll on PM page" · **Branch:** claude/project-thread-kvbile

## This PR: no long blank scroll under scrolling tables

- Nimish (22 Dec): /analytics/pm on Cosmos had a long blank scroll below the page. Measured live: document 4,126 px,
  content 2,631 px.
- Cause: `.v2-table-scroll` (kit table.css) clips its rows with `overflow: auto`, but was not a containing block. The
  `.v2-sr` screen-reader spans in each row are `position: absolute`, so they escaped the clip and sat at the table's
  full unscrolled height (2,124 px of rows), stretching the page. The phone media query already had the fix.
- Fix: `position: relative` moved from the phone rule to the base `.v2-table-scroll` rule, so it holds on every
  screen. Checked live by setting it in the browser: 4,126 -> 2,631 px.
- Test: apps/web/src/ui/v2/table-scroll-clip.test.ts (fails without the fix).
- Other pages checked live (Today, Machines, Spares, PM dates, Manpower): no extra height. Breakdowns had 57 px extra,
  likely the same cause, fixed by the same rule.

## Next

- After deploy, recheck /analytics/pm on Cosmos: page ends at the "How the jobs were judged" table.
