# Handoff: elevate the Breakdown log (thread "Make the breakdown log less bland", 15 Dec 2026)

## Done

- Pulse band above the log (`breakdown-log/pulse.ts`, `Pulse.tsx`, `elevate-log.css`): last day and last 7 days against
  normal, 30-day breakdowns + hours combo, "Hit hardest, last 7 days" machines that set the Machine filter.
- Chips All / Breakdowns / Planned (PM): `LogQuery.kind`, cut in `serve.ts` (`isPlanned`: code PM or the app's "PM due:" job).
- Cells keep their exact text: planned tag, day totals and code meaning are attributes drawn by CSS (`::before`/`::after`).
- Code badge dot by E/M family (`LogRow.family`). Words: namespace `log-pulse` (Gujarati blank).

## Blocked

Nothing.

## Next

- Row look (day bands, prose rows, thicker bars) belongs to the kit table pass (thread "Make Argus pages feel alive");
  it adds `group`/`prose` flags on the same two column lines in `View.tsx`.
- Glossary reading under the raw problem: not built (scope doc says why). Needs the stored reading in the figure and a
  better glossary for Gujarati-in-Latin text first.
- Unverified: the band on real staging data and at phone width (the chart and the card stack under 900 px).
- Staging finding, not fixed here: ref counters jump (WR next 51,480 with 527 WR tickets; BD next 91,288). Something
  allocates refs that are never used.
