# HANDOFF

_Overwritten at the end of every session. Keep under 30 lines. Facts only._

**Updated:** 2026-12-21 · **By:** project thread "Score production readiness with automated checks" · **Branch:** claude/project-thread-1ow3l6

## This PR: nightly readiness failures reach a person (issue 1092, ADR 0243, readiness step 10)

- `readiness.yml` gains `alert`, which runs last on main. `tools/readiness/alert.ts` raises an alert on a failed or
  cancelled check job, an area with no result, red data integrity, or no score. When it does, the job opens an issue
  labelled `readiness-alert`, assigned to `vars.READINESS_ALERT_TO` (default: the repo owner; Nimish only for now).
  A repeat failure comments on the open issue.
- The 21 Dec restore drill (new AWS account) is logged in docs/plan/restore-drill-log.md.
- manual.json: ops green (branch protection as Nimish set it, ADR 0244: ci-ok only, no bypass; Dependabot alerts on;
  drill, alert). Data protection stays red until the repo is private and GitHub purges old views.

## State after 21 Dec

- PR 1072 merged: real data out of the tree. The history scrub was pushed 14:58Z from Nimish's Mac (new main 1e889b9e,
  816 branches rewritten, 0 names). Any clone from before then must re-clone.
- CI interim: ARGUS_PRIVATE_DATA_OPTIONAL=1 until the repo is private and the read role is applied (ADR 0241).

## Next

- Step 23 done 21 Dec ~15:20Z: live Cosmos structure check clean (0/0/0), logged in docs/plan/live-data-checks.md.
- Nimish: make the repo private (then GitHub stops enforcing branch protection on the free plan), file the
  GitHub Support purge, and delete the pre-scrub backup on his Mac.
- First run of the alert job: tonight's 21:30Z run, or the dispatched run on main started 15:03Z (that one predates
  this PR, so it has no alert job).
