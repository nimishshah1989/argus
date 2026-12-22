# HANDOFF

_Overwritten at the end of every session. Keep under 30 lines. Facts only._

**Updated:** 2026-12-22 · **By:** project thread "Score production readiness with automated checks" · **Branch:** claude/project-thread-1ow3l6

## This PR: duplication under 3% (issue 1118, ADR 0270)

- Main read 3.0% duplication (6,759 of 227,569 lines), so code quality scored 3 of 6. A local SonarQube Community
  scan with the readiness.yml settings reproduced it: 5,858 lines were translation catalogues
  (`packages/shared/src/i18n/*.en.ts|*.gu.ts`), about 900 were real copies.
- Real copies removed with shared helpers: tools/import-cli.ts (write flags, staging guard, failure line for 5
  plant-data commands), domain cell-order.ts and repeat-clusters.ts, report Chart/Page types, shared xlsx
  columnName/cellXml, analytics-query.ts (server), ticket closed-breakdown events, desk fixture-base.ts,
  printed-page more-figures.tsx, monthly-report report-head.tsx, today-drill drill-actions.tsx, gallery
  v2-preview-screen.tsx, analytics page-content chart(), lists-specs listPage(), dashboard fixture whyThenDetail().
- Seed (Plan-base): readiness.yml `sonar.cpd.exclusions` for the catalogues only (all other rules still run on them),
  ADR 0270, RESERVED row Ready2 0270–0274, destinations.test.ts counts FigureRows/MoreFigures as figure tiles.
- Local result: 2.6% without the exclusion, 0.0% with it (56 lines left, dashboard fixture.ts: two decisions with
  the same shape and different data). 0 Sonar issues in the new files.

- The PR lists the approved screens whose files changed (`Screens:`); loop-guard refuses `Screens: none` when
  anything outside the kit changes, even a pure refactor.

## Next

- Expected score after merge: 92 (data protection 8 red until the repo is private and GitHub purges old views).
- Then apply infra/terraform/private-data.tf, add the CI fetch, drop ARGUS_PRIVATE_DATA_OPTIONAL (ADR 0241).
- Unverified here: pii.test.ts fails locally on files this PR does not touch (private data absent; CI sets
  ARGUS_PRIVATE_DATA_OPTIONAL=1).
