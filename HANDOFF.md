# HANDOFF

_Overwritten at the end of every session. Keep under 30 lines. Facts only._

**Updated:** 2026-12-21 · **By:** project thread "Score production readiness with automated checks" · **Branch:** claude/project-thread-1ow3l6

## This PR: nightly production-readiness score (issue 1056, ADR 0240)

- Seed `plan/readiness-seed`: ADR 0240, `.github/workflows/readiness.yml` (nightly 03:00 IST + on demand; reports only).
- Build: `tools/readiness/` (score.ts + test, openapi.ts from the route table, stack.sh local demo copy, load.js k6,
  crawl.ts, lighthouse.sh, integrity.sql, accepted.json triaged false positives, manual.json hand-judged areas),
  `.github/dependabot.yml`, 22P02 -> 404/422 (`kernel/bad-input.ts`), server image drops npm and runs apk upgrade
  (Trivy: 25 high -> 0), two polynomial regexes in packages/domain.
- First run by hand: 58/100; the automated score of the same outputs is 45 (stricter: unaccepted Sonar string-sort
  rule, missing triage). Scorecard: https://claude.ai/artifact/U5UtyhFfnXUJWKvAfmB6YH. Raw outputs:
  /mnt/project-files/readiness/first-run/.

## Next

- Repo is PUBLIC with real Cosmos data in docs/discovery/real-2026-11-13 (+ source/, bhavin-v3/, atlas-poc/cosmos.json,
  fixtures/answer-key). Move to private S3, then history rewrite after a merge freeze (coordinator announces).
- Other threads own: API fuzz depth, Cosmos-sized load, security/quality triage, speed.
