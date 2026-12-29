# HANDOFF

## Where this session stopped (29 Dec 2026, thread "Stop design slips on every page")

- Shared polish, round 1 (polish only: nothing moved, renamed or removed). A list's top buttons stay on one line:
  `CrudPage` wraps its `tools` in `.v2-crud-tools` (rhythm.css 20), so People's Add person, Upload People and Upload
  Logins sit on one row; an opened upload panel takes the full width under them.
- A Settings list's add/edit form (`.v2-crud > .v2-drawer`, crud.css) and a full-page detail opened from Settings
  (rhythm.css 21) start after the 264 px Settings menu. They started 60 px from the left and cut the menu's names in
  half.

## Next

- Shared polish round 2: the analytics thread's five kit faults (sticky action column covering the last column, KPI
  tile values level when a title wraps, Show detail summary look, thousands separators on bar labels, worst-first bars
  top-down).
- The layout check on every pull request (ADR 0390, branch claude/project-thread-yj8ftn): page walker
  `apps/web/e2e/layout/`, recipe docs/loop/layout-check.md. Known-faults list to be recorded in the e2e harness.
- Whole-app list: /mnt/project-files/design-sweep/LIST.md (four area threads review, fix and re-check their pages).
