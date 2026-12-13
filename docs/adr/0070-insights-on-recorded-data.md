# 0070 — Insights on the data Argus already records

Date: 13 Dec 2026 · Decided by: Nimish ("Build all 13 as listed", project thread "Find new insights for plant teams"). Code: PR #892. Placement follows ADR 0069 (PR #885, not yet merged): this ADR numbers itself after it.

## Context

The ~50 registered figures port Bhavin's old platform, which only had a breakdown log. The live app records much more on every ticket, and no figure read any of it (checked 13 Dec 2026 in `packages/domain/src/analytics`): the ticket's time split (`response_min`, `active_min`, `wait_min`, `vendor_min`, `handover_wait_min`), its pause events and their wait reasons, the four failure codes on the report, PM checklist readings (`pm_report.readings`), production's disputed sign-offs, who did each repair, the AMC and warranty register, and the `intervention` table (no code read or wrote it).

## Decision

### The thirteen insights

| #   | Insight                                                                                       | Reads                                                     | Window                            | Needs before it speaks |
| --- | --------------------------------------------------------------------------------------------- | --------------------------------------------------------- | --------------------------------- | ---------------------- |
| 1   | Where the downtime went (response, waiting, vendor, handover, repair)                         | ticket time split                                         | 90 days, live closed breakdowns   | 10 tickets             |
| 2   | Hours lost waiting for spares and vendors                                                     | pause events, wait reasons, part used, AMC vendor         | 90 days                           | 5 waits                |
| 3   | Fixed right the first time (same machine and fault again in 7 / 30 days), production disputes | reports (history too), failure component or problem group | 365 days                          | 20 fixes               |
| 4   | Response time by hour and weekday                                                             | report response time, ticket report time                  | 365 days                          | 30 timed rows          |
| 5   | Plain advice from the reliability fit                                                         | ticket 67's `reliability` figure, PM plan intervals       | the figure's own                  | a fitted machine       |
| 6   | Who knows how to fix what (coverage, never a ranking)                                         | report "done by", person active flag                      | 365 days                          | 30 fixes               |
| 7   | Did the PM work (breakdowns within 14 days after PM; late PM)                                 | PM jobs, reports                                          | 365 days                          | 20 PM jobs             |
| 8   | Failure modes by component and make/model                                                     | failure codes, machine make and model                     | 365 days                          | 15 coded reports       |
| 9   | PM reading drift (3 steps one way; outside 3 sd of own earlier 8)                             | PM readings                                               | 3 years                           | 4 readings             |
| 10  | Did the change work (before vs after against a comparison group)                              | `intervention`, reports                                   | 180 days each side, waits 60 days | —                      |
| 11  | Warranty and AMC claims (costed repair while under cover)                                     | asset register, spare cost                                | 365 days                          | 1 claim                |
| 12  | Shift handover cost (median downtime crossed vs not)                                          | ticket transfers, handover wait                           | 90 days                           | 5 crossed jobs         |
| 13  | Data health (missing reports, failure codes, wait reasons, PM readings)                       | the same rows                                             | 90 days                           | 10 tickets             |

The inbox items they raise use ADR 0069's `InboxItem` shape (PR 885/887): bounce-back, spares-wait, vendor-wait, single-technician, warranty-claim, pm-drift, data-gap.

### Choices inside it

- **A subpath, not the figure registry.** The layer is `@uptimo/domain/insights`, computed per request by `GET /api/v1/analytics/insights`. Adding thirteen keys to `FIGURES` would change the registry contract that protected files (`apps/web/src/ui/meaning/figures.ts`) and existing tests pin, which a build branch may not edit. Cost: the insights are not frozen into `kpi_snapshot`, so a month-end insight is not kept. Revisit if Nimish wants them in the monthly report.
- **Medians, not means**, for response and handover times: one job left overnight would otherwise move a whole band.
- **Reliability bands**: shape below 0.9 is early life, 0.9 to 1.3 random, above 1.3 wear-out. The suggested PM interval is the B10 life (one repair in ten has failed again), rounded down, in calendar days at the profile's hours a day × working days ÷ 365.
- **Coverage, not ranking**: insight 6 names who has fixed what but never orders people, because DATA-MAP question 4 (per-person figures) is still open.
- **Spare waits are named by the part the closing report used**, and vendor waits by the machine's AMC or warranty vendor that day: the pause itself names neither. Wrong when a technician waited for one part and used another.
- **Warranty claims are candidates**, not proven claims: the register does not say what a contract covers.
- **Intervention write**: `POST /api/v1/analytics/interventions`, maintenance head and admin (`canSettingsLists`), audited as `intervention.create`. The table moved to the plant module's ownership in `manifest.ts`.

## Cost if wrong

Remove `registerInsightRoutes` from `apps/server/src/modules/analytics/routes.ts` and the two `REPLY_SCHEMAS` lines: nothing else reads the layer. The intervention rows stay; they were the table's intended use (0015).

## Consequences

- Several insights read live-only fields (time split, waits, handover), which the 1,354 history rows lack: they stay quiet until weeks of floor use fill them.
- Inbox items use a local copy of `InboxItem` until ADR 0069's shared contract (PR #887) merges.

The screens. Each insight lands in the approved issues-first slots (ADR 0069): the inbox, the Dashboard verdict (1), the Breakdown explorer's groups (4, 7, 8, 12), the Machine page's Fix-first and All-the-numbers (5, 9, 10). That is screen work on the approved wireframes, in its own PR.
