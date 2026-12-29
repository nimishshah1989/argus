# HANDOFF

## Where this session stopped (29 Dec 2026, thread "Review and fix every screen's design")

- Shared polish, round 5 (polish only): a kit table that misses its card by up to 96 px is marked `data-tight`
  (ui/v2/table-fit.ts, loaded from main.tsx) and pads its cells 6 px a side (rhythm.css 33), so it fits and the
  pinned row button stops covering its last column (Bottleneck analysis "Score 5▏"). Far wider tables still scroll
  under the pinned button.
- Rounds 1-4 (PRs 1252, 1259, 1268, 1275) are merged; see LIST.md for what is live.

## Next

- Still open from the sweep: worst-first bar order (protected chart files), Waiting pill colour, phone tables as
  cards (layout change: on the Needs Nimish list).
- Layout check on every pull request (ADR 0390, branch claude/layout-check-wip in the sweep thread).
- Whole-app list: /mnt/project-files/design-sweep/LIST.md.
