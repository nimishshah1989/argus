# HANDOFF

_Overwritten at the end of every session. Keep under 30 lines. Facts only._

**Updated:** 2026-12-30 · **By:** project thread "Check every button and link" · **Branch:** claude/project-thread-c09ow4

## This PR: two dead buttons the link check found after PR 1340 merged

- Why-Why: the View read EntityOpenContext in the same component that renders EntityShell, so it got the default
  no-op; the row's Open now comes from the kit table (entityOfRow on `row.machine`), inside the shell.
- Data checklist: Page.tsx read DrillOpenContext outside the shell; "Open the entries" now opens
  `?drawer=figure:<key>` through useFigureParam.
- Link check: a press that reloads the whole app is flagged (`reload` fault in report.ts).
- Checked on a local demo copy: Why-Why row Open lands on the machine page; checklist opens the rows drawer.

## Blocked

- None.

## Next

- Plain anchors that reload the app (machine page tiles, figure tiles): the back-button thread is batching them.
- Name mismatches for Nimish (tab word vs page title), see /channel_private/link-check.md.
