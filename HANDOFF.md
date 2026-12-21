# HANDOFF

_Overwritten at the end of every session. Keep under 30 lines. Facts only._

**Updated:** 2026-12-21 · **By:** project thread "Make every page load under a second" · **Branch:** claude/project-thread-p8zmn9

## This PR: the figures read written once and tagged (speed)

- `apps/server/src/modules/analytics/figures-body.ts`: the GET figures reply text kept in the API process (8 newest) under the kept run's id, money right, years, date and a hash of person names. A hit skips the multi-MB jsonb read, the name swap and the JSON write; the stamp check and warm queueing stay.
- The reply carries `ETag` + `Cache-Control: private, no-cache`; `If-None-Match` with the same tag answers 304 with no body (the 30 s refresh, a reopened page).
- Only cached when the run id read before the build is still the kept one (a warm or cold compute in between is never filed under the new id).
- Local bench (`tools/load-figures.ts`, 5 years x 1,350 tickets): 1 reader p50 358 -> 62 ms; 4 readers p50 1,222 -> 259 ms.
- Test: `apps/server/test/analytics-figures-etag.test.ts`.

## Next (same thread)

- Cosmos per-route p99 from CloudWatch (needs Nimish's `aws sso login`), then web: split code per page, one language loaded, no 30 s refetch of unchanged data, one config read per page.
