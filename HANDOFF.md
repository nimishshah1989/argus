# HANDOFF

_Overwritten at the end of every session. Keep under 30 lines. Facts only._

**Updated:** 2026-12-22 · **By:** project thread "Score production readiness with automated checks" · **Branch:** claude/project-thread-1ow3l6

## This PR: readiness run fixes, 22 Dec (issue 1109, opened by the new alert)

- First run on main with everything merged (run 50928292558, d42d4ddf): 81/100. The alert job (ADR 0243) opened
  issue 1109 by itself because page speed had no result. That is the alert working as designed.
- Cause: lighthouse.sh waited a fixed 3 s for Chromium's debugging port, so Playwright's connectOverCDP got
  ECONNREFUSED and no page was measured. The script now polls /json/version for up to 60 s.
- API fuzz found one 500: tickets?since= with offset -20:12 (Postgres 22009). Dates Postgres can't hold
  (22007/22008/22009) now answer 422 like 22P02 (kernel/bad-input.ts).
- SonarQube: one new sort of ISO date strings (pm/figures.ts, from PR 1098) is triaged in accepted.json.

## Next

- GitHub did not start the scheduled 21:30Z Readiness run on 21 Dec, so the 23:46Z run was dispatched by hand.
  Check that the schedule fires tonight.
- Branch run 50947923247 scored 79 only because of that 500; expected 92 after it (quality is amber on 3% duplication). The rest is data protection (8): the repo goes private and GitHub purges old
  pull-request views (Nimish).
- When the repo is private: apply infra/terraform/private-data.tf, add the CI fetch, and drop
  ARGUS_PRIVATE_DATA_OPTIONAL (ADR 0241).
