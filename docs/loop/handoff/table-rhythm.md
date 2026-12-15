# Table rhythm + Work Flow declutter (thread "Make Argus pages feel alive")

Goal: Nimish, 15 Dec 2026: tables "v bland", Work Flow "v cluttered". Fix as a shared kit change every table inherits.

## Done

- `apps/web/src/ui/v2/table-rhythm.ts`: `rhythmOf(columns, rows, shown)` gives per-row bands (flip when the day or `group` changes, else zebra), which columns stay on one line (numbers, the grouping day, values of 16 characters or less; a blanket no-wrap made tables wider than their cards in gallery e2e), and which are quiet (same non-empty value on every row, 4+ rows). `cellMarks` puts `data-tight`/`data-quiet` on cells.
- `DataTable` and `PagedTable` use it (new optional `Column.group` and `Column.prose`); styles in `elevate.css` (one-line cells, band tint from the track token, solid tone bars, quiet ink-3, sticky `.v2-page-tabs` and the table head below it).
- `section-tabs.tsx`: tabs wrapped in `.v2-page-tabs` so they stick under the header.
- Breakdown log columns: date groups by day, problem is prose.
- Work Flow: "Right now" lists moved into the "Needs a look now" card (only lists that hold a job); figures with no data behind them dropped with one line (`quiet.ts` `quietFacts`); people grid lists only people with logged work and counts the rest (`engaged`).
- Tests: `table-rhythm.test.ts`, `work-flow/quiet.test.ts`. Existing tests untouched.

## Unverified

Dark theme, Gujarati, phone widths. Sticky tabs vs e2e clicks rely on CI. Gallery baselines not regenerated here.

## Conflicts expected

PR 989 (breakdown log thread) edits the same breakdown-log column lines; whoever merges second rebases.
