# HANDOFF

_Overwritten at the end of every session. Keep under 30 lines. Facts only._

**Updated:** 2027-01-01 · **By:** project thread "Keep the Desk menu simple" · **Branch:** claude/project-thread-f7hvmr

## This PR: Cosmos can release while the demo is down (ADR 0461)

- AWS blocked the Argus Staging account at about 10:40 UTC; the demo machine won't start. `deploy.yml` ran prod only
  after the demo succeeded, so no release could reach Cosmos. Nimish chose "Cosmos first, demo later" (card, 10:51Z).
- Seed plan/deploy-demo-down-seed: `deploy.yml` reads repo variable `DEMO_DOWN`; when `true` the build skips the
  staging sign-in and pushes to Argus Prod's registry only, the demo job is skipped, prod runs on build success.
- Prod pulls only from its own registry (`infra/instance/deploy.sh`). Unset or `false` = old behaviour.
- Checked: YAML parses; prettier. Not run: the workflow itself (it runs only on main).

## Blocked

- `DEMO_DOWN=true` must be set by a repo admin (Settings > Secrets and variables > Actions > Variables).

## Next

- Release order: plant tasks (1351), leave (1350), travel (1353, after S97 re-approval), manuals (1354).
- Demo missed releases: keep the list in the thread; set `DEMO_DOWN=false` when the demo is back, then re-run deploy
  on main's commit.
