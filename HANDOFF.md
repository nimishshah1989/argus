# HANDOFF

## Where this session stopped (29 Dec 2026, thread "Review and fix every screen's design")

- Shared polish, round 4 (polish only):
  - A kit table with no rows at all says "No rows to show." instead of "Nothing matches this filter"
    (data-table.tsx useRowOpen; the Data checklist test's expected text changed on the seed).
  - A table's search box is 280 px on a computer so its prompt is not cut (rhythm.css 31).
  - Phone pills beside a field or in a cell stay on one line; the Floor top line centres Account and SOS on the tabs (rhythm.css 1, 32).
  - A sideways-scrolling tab row scrolls its chosen tab into view (ui/v2/tab-in-view.ts, loaded from main.tsx).
- Rounds 1-3 (PRs 1252, 1259, 1268) are merged; see LIST.md for what is live.

## Next

- Still open from the sweep: worst-first bar order (protected chart files), Waiting pill colour, phone tables as
  cards (layout change: on the Needs Nimish list).
- Layout check on every pull request (ADR 0390, branch claude/layout-check-wip in the sweep thread).
- Whole-app list: /mnt/project-files/design-sweep/LIST.md.
