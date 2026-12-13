# Insights: thirteen capabilities on data Argus already records

Decided by Nimish on 13 Dec 2026 ("Build all 13 as listed", project thread "Find new insights for plant teams"). The proposal behind it is the Claude Doc "Argus: new insights for the plant team". **This decision should become an ADR**: `docs/adr/` is plan-branch only, so a `plan/` branch has to copy this record into `docs/adr/0070-insight-layer.md` (or the next free number).

## Why

The ~50 registered figures port Bhavin's old platform, which only had a breakdown log. The live app records much more on every ticket, and no figure read any of it (checked 13 Dec 2026 in `packages/domain/src/analytics`): the ticket's time split (`response_min`, `active_min`, `wait_min`, `vendor_min`, `handover_wait_min`), its pause events and their wait reasons, the four failure codes on the report, PM checklist readings (`pm_report.readings`), production's disputed sign-offs, who did each repair, the AMC and warranty register, and the `intervention` table (no code read or wrote it).

## What was built

| #   | Insight                                                                                       | Reads                                                     | Window                            | Needs before it speaks |
| --- | --------------------------------------------------------------------------------------------- | --------------------------------------------------------- | --------------------------------- | ---------------------- |
| 1   | Where the downtime went (response, waiting, vendor, handover, repair)                         | ticket time split                                         | 90 days, live closed breakdowns   | 10 tickets             |
| 2   | Hours lost waiting for spares and vendors                                                     | pause events, wait reasons, part used, AMC vendor         | 90 days                           | 5 waits                |
| 3   | Fixed right the first time (same machine and fault again in 7 / 30 days), production disputes | reports (history too), failure component or problem group | all data                          | 20 fixes               |
| 4   | Response time by hour and weekday                                                             | report response time, ticket report time (app only)       | all data                          | 30 timed rows          |
| 5   | Plain advice from the reliability fit                                                         | ticket 67's `reliability` figure, PM plan intervals       | the figure's own                  | a fitted machine       |
| 6   | Who knows how to fix what (coverage, never a ranking)                                         | report "done by", person active flag                      | all data                          | 30 fixes               |
| 7   | Did the PM work (breakdowns within 14 days after PM; late PM)                                 | PM jobs and history PM rows, reports                      | all data                          | 20 PM jobs             |
| 8   | Failure modes by component and make/model                                                     | failure codes (history: maintenance code), make and model | all data                          | 15 coded reports       |
| 9   | PM reading drift (3 steps one way; outside 3 sd of own earlier 8)                             | PM readings                                               | all data                          | 4 readings             |
| 10  | Did the change work (before vs after against a comparison group)                              | `intervention`, reports                                   | 180 days each side, waits 60 days | —                      |
| 11  | Warranty and AMC claims (costed repair while under cover)                                     | asset register, spare cost                                | all data                          | 1 claim                |
| 12  | Shift handover cost (median downtime crossed vs not)                                          | ticket transfers, handover wait                           | 90 days                           | 5 crossed jobs         |
| 13  | Data health (missing reports, failure codes, wait reasons, PM readings)                       | the same rows                                             | 90 days                           | 10 tickets             |

The inbox items they raise use ADR 0069's `InboxItem` shape (PR 885/887): bounce-back, spares-wait, vendor-wait, single-technician, warranty-claim, pm-drift, data-gap.

## Decisions inside it, each one arguable

- **All data till date** (changed 13 Dec after Nimish asked "why can't they be run on the data we already have till date?"). The analyses read from the earliest row, history and live together; `?from=` narrows it. Live-only insights (time split, waits, handover, data health) and inbox alerts keep 90-day windows, because an alert about 2023 is not actionable. Checked on Bhavin's converted files: 4,220 breakdowns and 398 utility events, 2022 to 2025, 83 machines; every row has "done by" and a shift, 3,679 a maintenance code, none a response time, spare or root cause.

- **All data till date (changed 13 Dec after Nimish asked "why can't they be run on the data we already have till date?").** The analyses read from the earliest row, history and live together; `?from=` narrows it. Live-only insights (time split, waits, handover, data health) and inbox alerts keep 90-day windows, because an alert about 2023 is not actionable. Checked on Bhavin's converted files: 4,220 breakdowns and 398 utility events, 2022 to 2025, 83 machines; every row has "done by" and a shift, 3,679 a maintenance code, none a response time, spare or root cause.

- **A subpath, not the figure registry.** The layer is `@uptimo/domain/insights`, computed per request by `GET /api/v1/analytics/insights`. Adding thirteen keys to `FIGURES` would change the registry contract that protected files (`apps/web/src/ui/meaning/figures.ts`) and existing tests pin, which a build branch may not edit. Cost: the insights are not frozen into `kpi_snapshot`, so a month-end insight is not kept. Revisit if Nimish wants them in the monthly report.
- **Medians, not means**, for response and handover times: one job left overnight would otherwise move a whole band.
- **Reliability bands**: shape below 0.9 is early life, 0.9 to 1.3 random, above 1.3 wear-out. The suggested PM interval is the B10 life (one repair in ten has failed again), rounded down, in calendar days at the profile's hours a day × working days ÷ 365.
- **Coverage, not ranking**: insight 6 names who has fixed what but never orders people, because DATA-MAP question 4 (per-person figures) is still open.
- **Spare waits are named by the part the closing report used**, and vendor waits by the machine's AMC or warranty vendor that day: the pause itself names neither. Wrong when a technician waited for one part and used another.
- **Warranty claims are candidates**, not proven claims: the register does not say what a contract covers.
- **Intervention write**: `POST /api/v1/analytics/interventions`, maintenance head and admin (`canSettingsLists`), audited as `intervention.create`. The table moved to the plant module's ownership in `manifest.ts`.

## Cost if wrong

Remove `registerInsightRoutes` from `apps/server/src/modules/analytics/routes.ts` and the two `REPLY_SCHEMAS` lines: nothing else reads the layer. The intervention rows stay; they were the table's intended use (0015).

## Not built here

The screens. Each insight lands in the approved issues-first slots (ADR 0069): the inbox, the Dashboard verdict (1), the Breakdown explorer's groups (4, 7, 8, 12), the Machine page's Fix-first and All-the-numbers (5, 9, 10). That is screen work on the approved wireframes, in its own PR.
