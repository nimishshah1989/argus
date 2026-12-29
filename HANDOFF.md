# HANDOFF

## Where this session stopped (30 Dec 2026, thread "Review and fix every screen's design")

- Shared polish, round 7 (polish only): printed figures tables group bare counts in number columns ("1585" ->
  "1,585") as they draw (ui/v2/format.ts groupedCount, used by ui/v2/domain/printed-table.tsx). The data, search and
  Excel keep the engine's text; a four-digit year (1900-2100) is left as it is.
- Rounds 1-6 (PRs 1252, 1259, 1268, 1275, 1282, 1284) are merged; see LIST.md for what is live and what is left.

## Next

- Still open from the sweep: worst-first bar order (protected chart files), Waiting pill colour, phone tables as
  cards (layout change: on the Needs Nimish list).
- Layout check on every pull request (ADR 0390, branch claude/layout-check-wip in the sweep thread).
- Whole-app list: /mnt/project-files/design-sweep/LIST.md.
