# HANDOFF

_Overwritten at the end of every session. Keep under 30 lines. Facts only._

**Updated:** 2027-01-01 · **By:** project thread "Get the demo back up" · **Branch:** claude/project-thread-vx47zd

## This PR: stand-in demo in Argus Prod (ADR 0462, accepted; LIVE since 1 Jan 13:52 UTC)

- Why: AWS identity hold on Argus Staging (241690290339) since 30 Dec; demo machine i-0200581b2bb4b8ca6 can't start.
  Only Nimish can clear it (deadline 4 Jan).
- `infra/demo/main.tf`: variable `manage_dns` (default true: Staging's plan unchanged), output `public_ip`.
  `infra/demo/tests/fallback.tftest.hcl`: offline `terraform test` (mocked providers), 2 runs pass.
- `deploy.yml`: repository variable `DEMO_ACCOUNT=prod` skips Staging's registry and moves the demo with the prod
  deploy role. Unset = unchanged. Not set yet.
- Runbook `infra/DEMO-FALLBACK.md`: plan must print ONLY-CREATES (20 resources, no DNS), apply, check on sslip name,
  one Route 53 batch (NS out, 2 A in), Caddy restart, then the reverse to move back. Local files in
  `infra/demo/.fallback/` (git-ignored).
- APPLIED on Nimish's card yes: i-045228535c6097eed, 13.232.14.207, release 8ec0c2a9; plan was 20 creates only.
  demo.uptimo.parallaxindia.com now A records in Prod's zone (NS to Staging saved in infra/DEMO-FALLBACK.md).

## Not done / next

- After this merges: repo variables DEMO_ACCOUNT=prod then DEMO_DOWN=false, so releases move the stand-in.
  Until then DEMO_DOWN stays true and the stand-in stays on 8ec0c2a9.
- New demo password must reach Bhaven from Nimish; no voice/AI/report keys on the stand-in unless Nimish says copy.
- Never stop, resize or replace the Cosmos server (i-069ee4610a0ba4961).
