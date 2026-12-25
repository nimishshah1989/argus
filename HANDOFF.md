# HANDOFF

## Where this session stopped (25 Dec 2026, thread "Set up clean staging and prod")

- Nimish approved (25 Dec 05:04Z) one Argus AWS organisation with two accounts: **Argus Prod** (067506874684, renamed from "New Project"; Cosmos and every paying company) and **Argus Staging** (241690290339, new; the demo and all prospect trials). Layout, release flow and bring-up steps: `infra/ACCOUNTS.md`.
- Done in AWS on 25 Dec (from Nimish's Mac): read-only inventory of all accounts; rename to Argus Prod; Argus Staging created (root = Nimish's Gmail plus-address); final dump of the old account's database stored in Argus Prod's backups bucket under `archive/old-account-118167167649/` and restored (6,451 tickets); Nimish's Gmail subscribed to the live alarm topic (it had no subscriber); `billing_email` in the Mac's git-ignored `infra/terraform/terraform.tfvars` switched to his Gmail.
- This PR: `infra/staging/` (staging account base: GitHub deploy role, the two image repositories, the `demo.uptimo.parallaxindia.com` zone, a cost alert) and `infra/demo` `zone_name` so the demo can live in its own delegated zone. Nothing in Argus Prod changes.

## Next

- Apply `infra/staging` and a new `infra/demo` in Argus Staging (ACCOUNTS.md steps 1-4), check the new demo on its sslip.io address, then cut DNS over (step 5) and recreate live trials (step 6).
- Staging-first `deploy.yml` + ADR on a plan/ seed branch (workflows and ADRs are plan-only), then `AWS_STAGING_ROLE_ARN`.
- Rename Cosmos's "staging" names to prod (secret, log group, record, docs) at night IST.
- On Nimish: support plan downgrade to Basic (console only), a phone number for alternate contacts, owner-email change via root sign-in (AWS refuses it by API for these accounts), yes to close the old account.
