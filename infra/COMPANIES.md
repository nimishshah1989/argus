# A second paying company on the shared server

Every paying company is a tenant on **Argus Prod** (`infra/ACCOUNTS.md`): one server, one database, one release for
all. A company is one row in `tenant`; every other table carries `tenant_id` with forced row-level security, so the
database itself refuses one company's rows to another's logins. The address picks the company: the first label of
`<slug>.uptimo.parallaxindia.com` is the slug (`tenantSlugFromHost`), and a login signed in at one address is refused at
any other.

**What two companies share:** the server and the database, so an outage or a bad release stops both, and every update
reaches both on the same day. A company gets a server of its own only if its contract or IT team requires it; that is a
second copy of `infra/terraform` with its own state, not a change here.

## Add a company (example: `resource`)

Nothing below replaces the Cosmos server: the address list lives in an SSM parameter, not in the server's user data.

1. **Address and DNS.** In the prod `terraform.tfvars` add the slug to `companies`:

   ```hcl
   companies = ["resource"]
   ```

   `terraform plan` must show only additions and in-place changes: one `aws_route53_record.company["resource"]`, the
   parameter `/uptimo/site-address` (now `cosmos.<domain>, resource.<domain>`) and its read policy. **Any replace of
   `aws_instance.server` means stop**, and the parameter must start with `cosmos.uptimo.parallaxindia.com` (prod sets
   `site_label = "cosmos"`). Then `terraform apply`. On the server, a list that does not start with the address the
   server was built with is ignored (`refresh-env.sh` keeps that one as `BASE_SITE_ADDRESS`), so a wrong value cannot
   take Cosmos's own address away.

2. **Certificate.** On the server (SSM Run Command, `AWS-RunShellScript`):

   ```bash
   /opt/uptimo/instance/deploy.sh addresses
   ```

   It copies the parameter into `/opt/uptimo/.env` and restarts Caddy only, on the running release; Caddy gets the new
   address its certificate. Cosmos is unreachable for the few seconds Caddy restarts. Every later release does the same
   copy by itself (`instance/refresh-env.sh`), so the list never drifts.

   The first time, the server must already have this release's `instance/` scripts (any release after this change).

3. **The company and its admin.** On the server, with the release that is running:

   ```bash
   cd /opt/uptimo && set -a && . ./.env && set +a
   docker run --rm --env-file migrate.env "$ECR_REGISTRY/uptimo-server:$(cat .current_tag)" \
     node_modules/.bin/tsx tools/company.ts new resource "Resource Engimech (India) Pvt. Ltd." \
     --admin "<admin's name>" --phone <mobile> --language en --allow-remote --production-confirm
   ```

   It prints the admin's username (`admin` unless `--username`) and a one-time password, shown once; the admin must
   change it at the first sign-in. The company starts empty: no machines, people, lists or plans. A slug that exists is
   refused and nothing is written. `company:list` shows every company, its plan and status.

4. **Setup.** The admin signs in at `https://resource.uptimo.parallaxindia.com` and loads the company through
   Settings > Company setup (templates or the setup workbook).

5. **Check.** `https://resource.uptimo.parallaxindia.com/api/v1/health` answers, the sign-in page shows no Cosmos logo,
   and a Cosmos login is refused there.

6. **AI (optional, ADR 0381).** A new company has no AI consent, so no AI feature sends its data even though the
   server has keys. Once it signs a letter (for plate reading alone, `machine-photos/consent-letter` in the project
   files), record it on the server: `pnpm ai:consent <slug> --letter <scan.pdf> --signed-on <YYYY-MM-DD> --by <its
   admin username> --features machine_plate --allow-remote --production-confirm`. `--withdraw` takes it back.

## Remove or pause a company

Not built as a command. Pausing is `UPDATE tenant SET status = 'suspended' WHERE slug = '<slug>'` as the owner: its
address then answers "Unknown company" and every sign-in ends. Deleting a company deletes everything it holds and needs
a backup first and the product owner's written yes.

## How isolation is proven

- `packages/db/test/isolation.test.ts`: every tenant table has forced row-level security with one policy; the app's
  logins have no bypass; files and push endpoints are scoped.
- `apps/server/test/company-isolation.test.ts`: two companies made by `company:new`; every GET in the API (321 calls)
  as the second company's admin, with the first company's ids in every path parameter, returns nothing of the first's.
  The same sweep as the first company finds its own rows (the control), so the check is not empty.
- Background jobs fan out over `job_tenant_ids()` and run each company inside `withTenant` on the app login, which row
  security filters; in-process caches are keyed by company.
- Bare-IP requests fall back to `DEFAULT_TENANT_SLUG` (`cosmos`), but Caddy answers only the listed addresses, so on the
  server no such request reaches the API.

Decision record: this file (the ADR folder is plan-only; ADR 0362 is kept for it).
