# Handoff — T3, the next-best date for a refused PM and the PM figures (14 Dec 2026)

**Thread:** "PM workflow" · **Branch:** wt/nextbest · **Plan-base:** the first commit on the branch after the lifecycle spine (ADR 0098 and the route count of `apps/server/test/reply-contract.test.ts`).

## Done

- ADR 0098: the rule for the next-best date, the three PM figures, and how each relates to what the product already computes.
- `packages/domain/src/pm-next-best.ts` (the package's `./pm-next-best` entry): the pure rule. `GET /api/v1/pm/occurrences/:id/next-best` returns up to three days, best first, each with the facts a screen needs to say why; with nothing free, `found: false`, a reason and the count of days taken by each cause.
- `packages/domain/src/pm-figures.ts` (`./pm-figures`): PM on time, the overdue list, breakdowns after PM. `GET /api/v1/pm/figures?from&to` returns all three, with the missed dates of the period.
- Shared arithmetic instead of copies: `pmOutcomeOf` and `pctOf` (PM compliance) judge a planned date; `AFTER_PM_DAYS`, `afterPmGap` and `afterPmJudged` (insight 7) are the window after a PM. Insight 7 and PM compliance compute what they did before.
- Tickets module, published reads: `pmTicketsForCalendar` (it existed), `openBreakdownsOfMachine`, `breakdownsReportedBetween`.
- Contracts: `pmNextBestReplySchema` in `packages/shared/src/pm-occurrence.ts`, `packages/shared/src/pm-figures.ts`. Role rules `canSuggestPmDate` and `canReadPmFigures` beside the others in `pm-lifecycle.ts`.
- Glossary: next-best date, PM on time, overdue PM, breakdowns after PM.

## For the next threads

- **PM screens:** the reply's facts are meant for Bhavin's sentence ("moved 2 days earlier to the nearest free working day", "outside the ±3 day window because the plan is busy", "1 other PM that day"). `propose-date` does not check the suggestions.
- **Planner (T4):** once `RosterAvailabilityPort` is real, a day with nobody free is found without any change here.
- **Daily PM limit as a plant setting:** `pmNextBestFor` takes `cap`; the route passes the calendar's `PM_CAP` (1). With 1, the cell and the people decide a day only through the roster (see ADR 0098, Consequences).
- **Holidays:** no holiday list exists; it would be one more fact per day in `PmDayFacts`.
- **Route count:** `reply-contract.test.ts` now expects 174.

## Blocked

Nothing.

## Unverified

- See ADR 0098, "Unverified": the roster is the stub; `expected_back_at` is rarely filled and the 2-day fallback is a guess; plans under 28 days are not treated specially; one time zone; nothing load-tested; no screen uses the routes.
- The full `pnpm test` and the e2e suite were not run; only the PM tests, the domain tests of the touched rules, the boundaries test and the reply contract test.
- Not deployed: nothing was pushed.
