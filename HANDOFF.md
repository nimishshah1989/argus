# HANDOFF

_Overwritten at the end of every session. Keep under 30 lines. Facts only._

**Updated:** 2026-12-21 · **By:** project thread "Fix everything in Bhaven's review notes" · **Branch:** claude/project-thread-n6xplc

## This PR: Bhaven's 21 Dec sheet comments, rows 17, 19, 35, 57, 66, 77, 80 (issue 1018, no ADR)

- Row 17 (Today, `?years=`): cards read "<from> to <to>" for the picked span (`spanOf` in dashboard/cards.ts), no
  30-day change when the span closed before today, and `withYears` keeps the lead card's identity so the
  breakdown-free card is drawn once. Test year-span.test.ts.
- Row 35 (register fleet timeline): hover capped at 12 machine lines per year across segments; `AddedInYear` under
  the chart (closed button, year select, register table of that year).
- Row 57 (breakdown log): `choiceGroups` lists the plant's segment codes other than CNC (config) plus the engine's
  other groups; the choice also shows on the empty log with "No breakdown recorded on <group> machines yet.".
  Test group-choice.test.ts.
- Row 66 check (report in project files, not git): A1-A3 numbers match the old tool except 2 workbook rows whose
  Hrs cell disagrees with Min; the Robot was on no register sheet of the whole workbook, now on the CNC master. Analytics sheets write
  numbers, not printed text (`sheetNumber`, seed plan/review-b66-seed). A4 table cut to the picked period; Settings team =
  maintenance + vendors with `person.default_shift`; `pnpm team:shifts <xlsx> --tenant` loads usual shifts (dry run first).
- Row 19: Today's response/repair cards link to /analytics/today/drill/response|repair (TimeView.tsx, response.ts);
  the response-repair reply gains optional byPerson, byShift, entries. Row 77: /desk/<id>/last (LastTenPage.tsx,
  `recentOf`). Row 80: Live "Every machine" card (board/fleet.ts, FleetSection.tsx); TV unchanged. Rows 19/77/80
  were judgment calls under Nimish's 21 Dec 13:52Z rule (decide, build, tell Bhaven after).
- Data: the 21 Dec export is loaded on Cosmos (58 phone tickets, 3 PM plans, 25 visits; snapshots
  uptimo-before-import-2026-12-21 and uptimo-before-pm-dates-2026-12-21). The workbook is not in the repo.

## Next

- Row 66 left: PM Plan sheet next-due (PM thread); run team:shifts on Cosmos; per-page downloads vs old page files.
- Seeds: plan/review-b66-seed (analytics numbers test), plan/review-b80-seed (Live control order lists; Plan-base).
- Rows waiting on Bhaven's notes: 29, 36, 38, 44, 53, 59, 67, 69. Data facts still for him: VC-38 2 Mar, VC-11 4 Apr hrs vs min.
