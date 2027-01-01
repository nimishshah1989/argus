# 0462 — A stand-in demo in Argus Prod while Argus Staging is blocked

- Status: accepted; applied 1 Jan 2027 13:50 UTC
- Decided by: Nimish (card "Start a temporary demo server in the Cosmos AWS account?", chose "Yes, start the temporary demo", 12:50 UTC)
- Date: 1 Jan 2027
- Asked by: Nimish, 1 Jan 11:40 UTC ("figure out how to get demo up again")

## Context

AWS put Argus Staging (241690290339) on an identity hold on 30 Dec 2026 and, on 1 Jan 2027, refused to start the demo
machine. Only Nimish can clear the hold (deadline 4 Jan), and Amazon's verification page was failing. ADR 0461 lets
Cosmos release without the demo; the demo itself stays down until the hold clears. Nimish chose on 25 Dec to keep the
demo out of the Cosmos account, and AWS says a new account delays the verification.

## Options weighed

1. **Same demo, its own machine, in Argus Prod** (`infra/demo` as it ran there until 25 Dec). About 14 US$ a month.
   Own network, database and role; shares only the account, the image registry, the DNS zone and the terraform state
   bucket (own key) with Cosmos.
2. **The demo company as a second tenant on the Cosmos server.** No new machine, but the nightly rebuild and trials
   would run on Cosmos's database, the demo commands refuse a database that holds another company (infra/DEMO.md,
   "The one rule"), and Cosmos runs `APP_ENV=production`. Rejected: risk to Cosmos.
3. **Outside AWS** (another cloud, or Nimish's Mac behind a tunnel): new vendor account and card, AWS keys copied out
   to pull images, or a laptop that must stay awake. Slower to set up and no release pipeline. Rejected.

## Decision

Option 1, only for as long as Staging is blocked:

- `infra/demo` gets `manage_dns` (default `true`, so Staging's plan is unchanged). The stand-in uses `false` and a
  separate state key (`demo-fallback/terraform.tfstate`), so it is checked on its sslip.io name before any address moves.
- The address moves by one reviewed change batch in Prod's zone: the NS delegation to Staging out, two A records in.
  The move back is the reverse batch.
- `deploy.yml` reads a repository variable `DEMO_ACCOUNT`. `prod`: the build does not push to Staging's registry and the
  demo job signs in with the prod deploy role. The new `argus-demo-release` policy adds the demo machine to what that
  role may send commands to; the role keeps its existing Cosmos grant, and the demo job only targets `Name=argus-demo`.
  Unset: unchanged.
- The stand-in has no voice, AI or report keys and a new password; copying any secret out of Staging needs Nimish's yes.

Runbook: `infra/DEMO-FALLBACK.md`.
