# HANDOFF

_Overwritten at the end of every session. Keep under 30 lines. Facts only._

**Updated:** 2026-12-20 · **By:** project thread "Fix everything in Bhaven's review notes" · **Branch:** claude/project-thread-n6xplc · **Issue:** 1018

## Bhaven's 19 Dec review (87 rows), batch 2 of 11: Today (rows 2 to 17, 20)

- Source rows: project files `bhaven-review/review-rows.md`. One PR per batch; the Desk rows (73 to 80) run in a parallel thread. Batch 1 (top bar, rail, Park for later) is PR 1019.
- Today = `screens/v2/dashboard/View.tsx`: `HeroSearch` (opens the shell search via `OpenSearchContext` in ui/v2/shell.tsx), clock, `DownLine`, years (`YearsChoice`, no longer in Today's header row), `TopCards`, `LiveLink`, groups `running`, `averages`, `saved` (cards.ts), `ResponseCards`, group `free`. Page reads in `today-reads.ts`.
- New `GET /api/v1/analytics/response-repair?years=` (analytics/response-repair-route.ts, repo `responseRepairRows` in tickets): stopped tickets, planned channels left out, machine segment in the setting `analytics.response-scope` (default CNC). Hands-on 0 = not recorded (history rows carry 0).
- Moves: inbox to Action Center (`after` prop, `TodayInbox`), Team load to Team Focus (`TodayTeamLoad`), tickets past their clock to Park (`ParkedTickets`); all read the same Today model (MovedFromToday.tsx).
- The three averages and no-downtime hours left the explorer's "Where the time goes" (each figure shows once; e2e `HOME` map moved them to today).

## Next

- Batch 3: row 82 (plant settings tiles). Then 4 (rows 33, 40), 5 (register), on per the issue. Rows 19, 80, 81 need a proposal to Bhaven first.
- The response-scope setting has no screen yet (row 81's settings work). Model fields `verdict`, `strips`, `actionCenter`, `teamFocus` are no longer drawn on Today; remove them when nothing else reads them.

## Unverified

- The response-repair route has a pure-function test, not a database test; checked by hand on the local demo (349 CNC breakdowns with response times, 3 with hands-on times).
