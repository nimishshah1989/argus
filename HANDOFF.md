# HANDOFF

## Where this session stopped (25 Dec 2026, thread "Set up clean staging and prod")

- Two-account layout is live (infra/ACCOUNTS.md, ADR 0333): demo.uptimo.parallaxindia.com served from Argus Staging (241690290339) since ~07:20Z; Cosmos runs APP_ENV=production in Argus Prod; PR 1205 merged (staging-first deploy.yml).
- First deploy after 1205 failed at the build job: Argus Staging's deploy role refused GitHub's OIDC token (subject didn't match). This PR adds `github_sub_prefix` to infra/staging, same as infra/terraform, so the staging role can trust the subject the repository actually sends. Nothing reached either account in that failed run.

## Next

- Apply infra/staging with the prod stack's `github_sub_prefix`, re-run deploy, check demo then Cosmos on the new commit.
- Old demo and old account 118167167649: stopped first; deletion for good after Nimish's yes on the list.
