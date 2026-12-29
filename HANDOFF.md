# HANDOFF

## Where this session stopped (29 Dec 2026, thread "Review and fix every screen's design")

- Shared polish, round 6 (polish only): on a phone, the first text column of a kit table with pinned row buttons is
  given the room left of the buttons (`--v2-room`, `data-room`, ui/v2/table-fit.ts) and wraps inside it (rhythm.css
  34), so the buttons no longer cover the row's name (PM plans, Shifts). Later columns still scroll under them.
- Rounds 1-5 (PRs 1252, 1259, 1268, 1275, 1282) are merged; see LIST.md for what is live.

## Next

- Still open from the sweep: worst-first bar order (protected chart files), Waiting pill colour, phone tables as
  cards (layout change: on the Needs Nimish list).
- Layout check on every pull request (ADR 0390, branch claude/layout-check-wip in the sweep thread).
- Whole-app list: /mnt/project-files/design-sweep/LIST.md.
