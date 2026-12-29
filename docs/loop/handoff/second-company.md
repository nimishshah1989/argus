# Handoff: a second paying company on the shared server (29 Dec 2026)

Thread "Set up Resource as a new company". Nimish is onboarding Resource Engimech (India) Pvt. Ltd. beside Cosmos:
same server and database, its own tenant `resource`, address `resource.uptimo.parallaxindia.com`. Runbook:
`infra/COMPANIES.md`. Nothing live was touched.

## Done

- `pnpm company:new <slug> "<Name>" --admin "<name>" [--phone] [--language]` and `pnpm company:list`
  (`tools/company.ts`, `apps/server/src/seed/company-new.ts`): an empty company with one admin, one-time password,
  forced change at first sign-in; refuses an existing or reserved slug; remote writes need `--production-confirm`.
- Addresses without replacing the server: Terraform `companies = [...]` (`infra/terraform/companies.tf`) adds a DNS
  record per company and writes SSM parameter `/uptimo/site-address`; `instance/refresh-env.sh` copies it into `.env`
  on every release (ignored unless it starts with the server's own first address); `deploy.sh addresses` restarts only
  Caddy.
- Isolation proof: `apps/server/test/company-isolation.test.ts` (321 GET calls as company two with company one's ids,
  nothing leaks; the same sweep as company one finds its rows); `tools/site-addresses.test.ts`.
- Customer-facing "Argus" gone; the name is `PRODUCT_NAME` in `packages/shared/src/product.ts`, catalogue strings say
  `{{product}}` (web i18n `defaultVariables`), guard `tools/product-name.test.ts`.

## Not done / next

- Cosmos's form numbers (CE-MTN-F-01/02/04, CE-MTN-F-10 on the PM report) are still every company's default. The fix
  needs a migration and edits to existing tests (plan-only): waits on Nimish's yes for `plan/company-doc-numbers-seed`.
  Patch ready: `/mnt/project-files/second-company/doc-numbers.patch` (36 files, applies on 5982dbf: migration 0162,
  ADR 0362, `doc-ref.ts` removed, blank number = no "Document no." line). `PM_DATES_TITLE` keeps CE-MTN-F-02 because
  it is also the lookup key of Cosmos's stored PM plans.
- `v2cmp.source` still says "the Argus breakdown log" (pinned by compare/live.test.ts): moves with the same seed.
- `apps/server/src/modules/imports/setup/template-file.ts` sheet name "Argus lists": templates thread's file.
- Going live (Nimish's go): terraform apply with `companies = ["resource"]`, `deploy.sh addresses`, `company:new`.
  Still needed from Nimish: admin's name and phone, plant size, start date, and whether Resource's IT needs its own server.
