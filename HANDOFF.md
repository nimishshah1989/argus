# HANDOFF

_Overwritten at the end of every session. Keep under 30 lines. Facts only._

**Updated:** 2026-12-21 · **By:** project thread "Score production readiness with automated checks" · **Branch:** claude/project-thread-1ow3l6

## This PR: readiness run fixes after the scrub (issue 1056)

- The first scored run after the scrub (run 50829066053, main 1e889b9e) scored 65 out of 100. manual.json was still the
  pre-1093 version. Two of its results were broken: secrets came out red with 15 of 17 open, and SonarQube did not run.
- Secrets: `.gitleaksignore` fingerprints name commit ids, and the scrub changed every id. This PR adds the same 17
  false positives under their new ids. The old lines stay, so older clones still match.
- SonarQube: `change_password` failed with exit 22. Newer SonarQube refuses a password without upper case, lower case, a
  digit and a symbol. The workflow change is on the seed.
- Nightly fuzz (stack.sh step 4b) now uses the fuzz thread's recipe (ADR 0255, docs/TESTING.md section 11): `pnpm openapi`, then
  fuzz:seed, fuzz:config and Schemathesis with fuzz-hooks.py, against its own NODE_ENV=test API on port 3001. It runs
  after the data checks. `fuzz-share.ts` reads the HAR file and works out the share of operations that answered 2xx;
  `api()` is green only at 0 failures, 0 5xx and at least 80% 2xx. This was verified by a workflow_dispatch run on
  this branch.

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
