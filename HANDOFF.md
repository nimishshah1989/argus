# HANDOFF

_Overwritten at the end of every session. Keep under 30 lines. Facts only._

**Updated:** 2026-12-22 · **By:** project thread "Score production readiness with automated checks" · **Branch:** claude/project-thread-1ow3l6

## This PR: two new readiness findings, 22 Dec (after PR 1111)

- Branch run 50951120836 (PR 1111 head) scored 73: page speed green, the 500 gone, but the fuzzer and signed-in
  ZAP are random and found two new things.
- API: PUT /api/v1/lists/:list/:code took the code from the path with no length check, so a 43-character code
  was stored and every later GET /settings/lists/<list> broke its reply contract (code 1-40). Now 422 (test
  apps/server/test/list-item-code-length.test.ts, fails without the fix).
- ZAP 40018 (SQL injection) on speech/notes, support-access, tickets/id/handback: checked, false positives,
  accepted per path in tools/readiness/accepted.json with the reason.

## Next

- Score should be 92 after this; data protection (8) waits on the repo going private and the GitHub purge.
- Fuzz and ZAP vary run to run: read each nightly alert's findings rather than assuming a flake.
- When the repo is private: apply infra/terraform/private-data.tf, add the CI fetch, drop
  ARGUS_PRIVATE_DATA_OPTIONAL (ADR 0241).
