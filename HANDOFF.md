# HANDOFF

_Overwritten at the end of every session. Keep under 30 lines. Facts only._

**Updated:** 2026-12-22 · **By:** project thread "Score production readiness with automated checks" · **Branch:** claude/project-thread-1ow3l6

## This PR: ZAP placeholder addresses don't count (alert issue 1113)

- Main run 50957770774 (7ebc5190, after PRs 1111 and 1112) scored 79. The alert opened issue 1113.
- Web scan red: ZAP 40018 (SQL injection) again, on spares/stock/batches/id/check, tickets/id/assign and
  tickets/id/correct, plus support-access (already accepted). That is the third run in a row with a different set.
  Root cause: ZAP went through Caddy to :3000 with production rate limits, and 46,931 of about 49k replies at
  placeholder paths were 429. stack.sh step 6 now gives ZAP its own API (:3003, e2e rate limits, server-zap.log).
  zap-status.ts summarises that log into zap-status.json. zap.ts ignores an instance only at a path with a literal
  "id" segment that answered 404 every time (coordinator's condition). Tests: web-scan-placeholder.test.ts.
- Page speed amber: mobile_floor scored 87 (total blocking time 530 ms) after 18/18 on the two runs before it.
  That is the speed thread's area. Not changed here.

## Next

- Score after this should be 88-92, depending on mobile_floor. Data protection (8) waits on the repo going
  private and the GitHub purge (Nimish).
- Next ZAP step: feed openapi-zap.json real ids from fuzz:config, so ZAP reaches the handlers.
- When private: apply infra/terraform/private-data.tf, CI fetch, drop ARGUS_PRIVATE_DATA_OPTIONAL (ADR 0241).
