# Handoff: the thirteen insights on their question pages (ADR 0077)

Branch `claude/insights-pages-1797170000`. Plan seed: `plan/insights-pages-seed` (ADR 0077, COVERAGE.md rows), merged
into the build branch.

## Done

- `apps/web/src/analytics-insights.ts`: `useAnalyticsInsights` / `analyticsInsightsQuery`, the figures read's resource
  pattern, reply checked by `insightsReplySchema`; `?years=` becomes `from` (`insightsFrom`). Re-exported from `api.ts`.
- `screens/v2/insights/`: pure adapters reply → `InsightBlock` (`breakdowns.ts` 1 2 3 4 8 12, `machines.ts` 5 10 11 9,
  `team.ts` 6 7 13, `blocks.ts` page map), `inbox.ts` (server items → Today `InboxItem`, codes not ids),
  `Insights.tsx` (`InsightsSection` card, `LiveInsights` per page), `reply-fixture.ts`.
- Wired: explorer's existing `insights` slot (all four routes), new optional `insights` slot on the register, Team and
  Data checklist Views (`live.tsx`), Today's inbox `extra` (`dashboard/Page.tsx`).
- Gallery view `v2-insights` (`&page=explorer|register|manpower|checklist|today`, `&state=thin`), spec
  `e2e/gallery/v2-insights.spec.ts`; unit tests beside the adapters. Catalogue `analytics-v2-insights` (gu blank).

## Blocked

Nothing.

## Next

- The live pages are not checked against a running server here (the route needs the DB stack); a failed read shows
  nothing extra.
- `?years=` maps to `from` only; the route has no end date, so a past year still reads up to today.
- Gujarati for the `v2in.*` keys in the next sweep.
