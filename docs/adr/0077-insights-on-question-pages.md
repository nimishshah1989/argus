# 0077 — The thirteen insights on their question pages

Date: 13 Dec 2026 · Decided by: Nimish (approved the insight-to-page map; ADR 0078 records the map with the question tabs). Code: the `insights-pages` PR. Builds on ADR 0070 (the insights) and ADR 0072 (issues-first pages, one inbox).

## Context

`GET /api/v1/analytics/insights` (ADR 0070) computes thirteen insights and their action-inbox items, but no screen read it. Nimish approved a map that puts each insight on the question page whose question it answers. The pages already follow ADR 0072: verdict, Fix first, one chart, then "All the numbers", closed. An insight is not a figure with a target, so it is not a Fix-first card, and it must not push the chart down.

## Decision

1. **Placement.**

   | Page                                      | Insights                                                                                                                                                                                                |
   | ----------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
   | Today (S01)                               | the reply's `inbox` items join "What needs you now" through the existing seam (`inboxOf(own, extra)`), ranked with the page's own items                                                                 |
   | Breakdown explorer (S09, all four routes) | 1 where the downtime went · 2 waits for spares and vendors · 3 fixes that held (first-time fix and bounces) · 4 response time by hour and weekday · 8 which parts fail · 12 what a shift handover costs |
   | Machines register (S03)                   | 5 how each machine fails (reliability advice) · 10 did the change work · 11 warranty and AMC claims left · 9 PM readings drifting                                                                       |
   | Team (S10)                                | 6 who knows each machine (coverage only: names, alphabetical, no counts beside a person, never a ranking) · 7 did the PM work                                                                           |
   | Data checklist (S16)                      | 13 fields the insights need (data health)                                                                                                                                                               |

2. **Where on the page.** One card, "What the records also show", after the chart (on the register, after the worst-first list; on the Data checklist, under the key figures) and before "All the numbers". The verdict, Fix first and the chart still open the page.

3. **The block.** Each insight is a title that states the finding with its counted numbers ("88% of fixes held 30 days; 13 came back"), one plain sentence, and its rows in the kit's engine table inside a closed "Show the numbers" fold (`Panel`, `ShowDetail`, `EngineTable`; tokens only). An insight whose `basis` is not enough prints one grey line naming how many records it has and needs; one with nothing to say prints one grey line saying so. Neither prints a number the server did not count.

4. **Data rules.** The web reads the route with the figures read's auth and fetch; the page's `?years=` becomes the route's `from` (1 January of the first year; `all` and the default read every row). No engine id reaches the screen: machines are their codes (insight 5 resolves ids through `/config`; an unknown machine is left out), an inbox link to a machine is rewritten to its code. Rupees show only when the server sent them (it withholds them below heads and admin). A failed or refused read shows nothing extra; the rest of the page never waits on it.

## Consequences

- The four pages and Today gain an optional `insights` slot (`extra` on Today); the gallery view `v2-insights` draws every block, thin and full.
- Wording lives in the `analytics-v2-insights` catalogue namespace (Gujarati blank until the next sweep).
- An insight later moved to a Fix-first card (when it gains a target) leaves this card in the same change.
