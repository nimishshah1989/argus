# HANDOFF

_Overwritten at the end of every session. Keep under 30 lines. Facts only._

**Updated:** 2026-12-22 · **By:** project thread "Score production readiness with automated checks" · **Branch:** claude/project-thread-1ow3l6

## This PR: ZAP placeholder addresses don't count (alert issue 1113)

- Main run 50957770774 (7ebc5190, after PRs 1111 and 1112) scored 79. The alert opened issue 1113.
- Web scan red: ZAP 40018 (SQL injection) again, this time on spares/stock/batches/id/check, tickets/id/assign,
  tickets/id/correct and support-access. That is the third run in a row with a different set. All but
  support-access (already accepted) are ZAP's placeholder paths with the literal "id", which answer 404 before any
  handler code (ADR 0240). tools/readiness/zap.ts now skips instances at such paths (test
  web-scan-placeholder.test.ts). Replayed on that run's zap-auth.json: signed in 0 high.
- Page speed amber: mobile_floor scored 87 (total blocking time 530 ms) after 18/18 on the two runs before it.
  That is the speed thread's area. Not changed here.

## Next

- Score after this should be 88-92, depending on mobile_floor. Data protection (8) waits on the repo going
  private and the GitHub purge (Nimish).
- Better root fix for ZAP: feed openapi-zap.json real ids from fuzz:config, so ZAP reaches the handlers.
- When private: apply infra/terraform/private-data.tf, CI fetch, drop ARGUS_PRIVATE_DATA_OPTIONAL (ADR 0241).
