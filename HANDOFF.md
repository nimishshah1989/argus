# HANDOFF

_Overwritten at the end of every session. Keep under 30 lines. Facts only._

**Updated:** 2026-12-22 · **By:** project thread "Score production readiness with automated checks" · **Branch:** claude/project-thread-1ow3l6

## This PR: phone page speed on the median of 3 runs

- Branch run 50962794476 (PR 1114 head) scored 85: web scan green (ZAP on its own API, 0 replies of 429),
  page speed amber only for mobile_floor 85 (87 the run before; 18/18 two runs before that).
- The speed thread showed it is runner noise: the scripts were byte-identical, and the runner CPU benchmark fell
  from 2652 to 2390. The coordinator asked for the median of 3 runs, as Lighthouse advises.
- lighthouse.sh runs each phone page 3 times (mobile_<page>.run<N>.json); desktop runs once. score.ts groups by
  page (pageOf) and scores the median. Targets are unchanged (phone Floor 90, other phone 80, desktop 90). Tests:
  page-speed-median.test.ts.

## Next

- Expected score after this: 89 (data protection 8 red, code quality 3 of 6 on 3% duplication).
- Data protection waits on the repo going private and the GitHub purge (Nimish). Then apply
  infra/terraform/private-data.tf, add the CI fetch, drop ARGUS_PRIVATE_DATA_OPTIONAL (ADR 0241).
- Next ZAP step: give openapi-zap.json real ids from fuzz:config, so ZAP reaches the handlers.
