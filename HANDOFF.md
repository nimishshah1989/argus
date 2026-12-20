# HANDOFF

_Overwritten at the end of every session. Keep under 30 lines. Facts only._

**Updated:** 2026-12-20 · **By:** project thread "Fix everything in Bhaven's review notes" · **Branch:** claude/project-thread-n6xplc · **Issue:** 1018

## Bhaven's 19 Dec review (87 rows), batch 3 of 11: Settings menu (row 82)

- Source rows: project files `bhaven-review/review-rows.md`. One PR per batch; the Desk rows (73 to 80) run in a parallel thread. Batch 1 = PR 1019, batch 2 (Today) = PR 1021, both merged and live.
- Cause of row 82: wide `/settings` drew the 20-link menu, then the page below it, so every click changed the page off screen. No click error. Fix: `screens/v2/settings/View.tsx` wide branch wraps menu and page in `.v2-settings` (settings.css, two columns, sticky menu). Phone unchanged; DOM order unchanged, so the gallery order lists hold.
- Checked on a local demo build at 1440 and 1100 px: Company setup, Segments and groups, PM plans, Glossary each show their heading at the top of the view.

## Next

- Batch 4 (rows 33, 40: tables scroll and back), then 5 (register), on per the issue. Rows 19, 80, 81 need a proposal to Bhaven first.
- The response-scope setting (batch 2) has no screen yet (row 81). Today model fields `verdict`, `strips`, `actionCenter`, `teamFocus` are no longer drawn; remove when unused.

## Unverified

- Row 82 says "tiles"; the wide Settings menu is a list, not tiles. I read it as this menu (it names Company setup, Segments, PM plans). If Bhaven meant another screen, it is still open.
