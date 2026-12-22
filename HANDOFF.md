# HANDOFF

_Overwritten at the end of every session. Keep under 30 lines. Facts only._

**Updated:** 2026-12-22 · **By:** project thread "Give prospects their own trial logins" · **Branch:** claude/project-thread-h2qym6

## This PR: prospect trials on the demo server

- A trial = a copy of the demo company beside it (same server and database), under the prospect's name, at
  `<label>.demo.uptimo.parallaxindia.com`, one fresh password, logins without a forced password change.
- Ends by itself: `tenant.plan = trial:<last day>`; the nightly reset suspends it after its last day (sign-in stops,
  sessions end) and deletes it the night after. `trial extend` / `trial end` / `trial list` by hand.
- `demo:create` / `demo:reset` / `trial new` accept a database holding only the demo and trials; any other company
  is still refused. Code `apps/server/src/seed/demo-trials.ts`, `tools/demo-trial.ts`, `infra/demo/instance/reset.sh`
  (`reset.sh trial ...`; Caddy's `SITE_ADDRESS` gets each live trial's names). Docs: `infra/DEMO.md` "Prospect trials".
- Terraform: wildcard record `aws_route53_record.demo_trials` (`*.demo.<domain>`), allow_overwrite.
- Tested: vitest demo-trials (8), demo-company, demo-live, demo-pm, erased-stays-erased; typecheck, lint, precheck.
- No ADR file: docs/adr is plan-only; the decision is written in infra/DEMO.md.

## Next

- After merge (deploy ships reset.sh): create the wildcard record in Route 53 (same as terraform), make a test trial
  on the demo, sign in on its address, then `trial end` it.
- Unverified until then: Caddy certificate for a trial name, reset.sh trial path on the real box.
