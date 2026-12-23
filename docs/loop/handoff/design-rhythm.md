# Handoff: design rhythm, round 4 (PR 1183)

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
  - chat/Start.tsx: pickers wait for their lists (chat-voice.spec.ts:11 failed when the menu became the search box mid-tap).
- Pictures: /mnt/project-files/design-rhythm/round4/.

## Next

- CI green, merge, live check on Cosmos and the demo.
- Next seed: the older wording "X is N× the average of the others (value)" on the screens that pass no measure (pinned by
  insight.test.ts and shift-kpis/insight.test.ts); ADR 0313's file name.
- Park list scrolls about 75 px at 1440 (its Clock column holds a sentence).
