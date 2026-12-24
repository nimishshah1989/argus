# Handoff: design rhythm, after round 5 (Desk buttons)

- Round 5 (24 Dec, branch claude/project-thread-6tlkrk): rhythm.css 16 to 18 (from 1024 px a button in a column is as wide
  as its words; Desk list heads have no empty band; stacked Settings cards are padded), `.v2-desk-tools` (phone-app.css) puts
  the Desk's report and "Find a fix" at the top right, Find a fix is a one-line search with cards side by side, and
  `momentText` (ticket-rows.tsx) dates a time that is not today. Pictures: /mnt/project-files/design-rhythm/round5/.
- After it: `EngineTable` takes `onLink` (a row that is a ticket opens its link, `rowTarget`) and `printsLonger` lets a
  sentence that sorts by a code wrap; `.v2-past-clock` (rhythm.css 19) fits Desk > Open's table on a 1280 px laptop.

- Round 4 (PR 1183) merged as f5795cd4. Follow-up on the same branch: `--v2-short-table: 100%` (rhythm.css) lets a page make
  its short tables fill; the PM day page uses it, because its other cards all run the full width.

## Round 4 notes

## Where this session stopped (23 Dec 2026, thread "Set one design rhythm for every page", round 4)

- Round 3 (PR 1171, ADR 0313) merged as b108df58: row "Open" button, full-width tables, one font. `RowOpenButton` lives in
  ui/v2/paged-table.tsx (the ADR says table-parts.tsx; correct it on the next seed).
- Round 4, branch claude/project-thread-6tlkrk, no protected file touched:
  - Breakdown log: even rows, code once, day total on hover (printed on touch), bars of one length (breakdown-log/Cells.tsx).
  - `isLabelHead` (ui/v2/table-look.ts): cell, serial, Sr No, model... stay left even when their values are digits.
  - DocHead: small "Edit" beside the document number (accessible name unchanged).
  - `PrintedDataTable` and `EngineTable` take `takeaway`: a section's note is drawn in its table's card.
  - `outlierTakeaway`/`takeawayFor` take an optional `measure`; Manpower and the Machines age line use it.
  - rhythm.css 12 to 14: bar track 72 px, cards in a gapless stack get the page gap, "Show the numbers" closer to its chart.
  - breakdown-add/Page.tsx: the photo picker goes while saving. A photo added after Save, before the ticket showed, went to
    the leaving form and was lost; e2e/breakdown-photos.spec.ts:15 caught it (it passed only on retry on main).
- Pictures: /mnt/project-files/design-rhythm/round4/.

## Next

- CI green, merge, live check on Cosmos and the demo.
- Next seed: the older wording "X is N× the average of the others (value)" on the screens that pass no measure (pinned by
  insight.test.ts and shift-kpis/insight.test.ts); ADR 0313's file name.
- Park list scrolls about 75 px at 1440 (its Clock column holds a sentence).
