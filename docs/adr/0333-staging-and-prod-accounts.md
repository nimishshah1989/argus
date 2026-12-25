# 0333 — One Argus organisation: Argus Staging takes every release before Argus Prod

Date: 25 Dec 2026 · Thread "Set up clean staging and prod". Nimish asked for one clean setup: one Argus account holding the billing and card, with a staging and a prod environment; Cosmos and every onboarded company on prod; the demo and client trials on staging. Until now Cosmos, the demo and the trials shared one account ("New Project"), the code called Cosmos "staging", and every release reached Cosmos before the demo.

## Decision

1. **One organisation, two app accounts.** The management account (663327273760) holds billing and sign-in only. **Argus Prod** (067506874684, renamed from "New Project") runs Cosmos and every paying company as tenants of one stack. **Argus Staging** (241690290339, new) runs the invented demo company and every prospect trial. Accounts, not two environments in one account, so a staging key, script or cost can never reach a customer's data. Nimish chose this on a card, 25 Dec 05:04Z.
2. **A paying company is always on prod; a prospect, trial or sales demo always on staging.** Staging never holds a customer's real data, not even a copy (ADR 0190's demo rule still holds).
3. **Staging first.** A merge to `main` builds the images once and pushes them to both registries; the demo moves to the release and must report the new commit; only then does prod deploy the same tag. This keeps Nimish's 17 Dec rule (whatever ships to Cosmos ships to the demo) and puts the demo first. Rollback acts on prod alone.
4. **Demo hold.** The repository variable `DEMO_HOLD=true` stops every release before it touches either account, so a running sales demo never changes mid-way. Lifting it needs a re-run of the latest deploy.
5. **The demo lives in its own DNS zone** (`demo.uptimo.parallaxindia.com`, in Argus Staging), delegated from Argus Prod's zone with one NS record, so the staging account changes only its own records.

## Consequences

- Two GitHub secrets: `AWS_ROLE_ARN` (Argus Prod) and `AWS_STAGING_ROLE_ARN` (Argus Staging). The workflow refuses to run with either missing.
- Staging does not catch problems that only show at Cosmos's data volume; prod deploys still snapshot before migrating and keep one-button rollback.
- Leftover "staging" names on prod (secret `uptimo/staging`, log group, a DNS record, docs) are renamed separately.
- Layout, bring-up and undo steps: `infra/ACCOUNTS.md`.
