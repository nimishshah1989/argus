# AWS accounts: one Argus, staging and prod

Decided by Nimish on 25 Dec 2026. One AWS organisation, one bill, one card, one sign-in, and two accounts that cannot
see each other's data.

| Account                        | Id           | Holds                                                                                                                 |
| ------------------------------ | ------------ | --------------------------------------------------------------------------------------------------------------------- |
| Argus Management Account       | 663327273760 | Billing, the card and sign-in. Nothing runs here.                                                                     |
| **Argus Prod**                 | 067506874684 | Cosmos and every paying company (one stack, one database, a tenant per company). The zone `uptimo.parallaxindia.com`. |
| **Argus Staging**              | 241690290339 | The demo company and every prospect trial (`infra/demo`), its zone `demo.uptimo.parallaxindia.com`, its images.       |
| Argus Identity Delegated Admin | 324313910228 | Runs AWS sign-in (Identity Center) for the organisation. Made by AWS; nothing of ours.                                |

Region for both app accounts: `ap-south-1` (Mumbai). Customer data stays in India.

Rules:

- A paying company is always a tenant on **prod**. A prospect, a trial or a sales demo is always on **staging**.
- Staging never holds a customer's real data, not even a copy. The demo is invented (`infra/DEMO.md`).
- Every release reaches staging first. Prod gets the same images only after staging is live and its checks pass.

## How a release flows

1. A merge to `main` builds the two images once and pushes them to **both** accounts' registries.
2. The demo machine in Argus Staging moves to the release (`reset.sh release`: migrate and restart, no rebuild), then
   its health must report the new commit.
3. Only then does Cosmos's machine in Argus Prod deploy the same tag (snapshot, migrate, start, health and PDF checks).
4. **Demo hold:** set the repository variable `DEMO_HOLD` to `true` while a sales demo is running. Releases then stop
   before touching staging or prod; set it back to `false` (or delete it) and re-run the latest deploy.

Rollback (`workflow_dispatch`, action `rollback`) acts on prod only; the demo follows on the next release.

This keeps Nimish's 17 Dec rule (whatever ships to Cosmos ships to the demo) and turns it round: the demo gets it first.

## Bring up Argus Staging (once)

From the Mac, signed in with `aws login --profile argus-demo` (pick Argus Management Account). The profile for the
staging account assumes `OrganizationAccountAccessRole` in 241690290339.

1. **State bucket:** `aws s3api create-bucket --bucket argus-staging-tfstate-241690290339 --region ap-south-1 --create-bucket-configuration LocationConstraint=ap-south-1`,
   then versioning on and public access blocked.
2. **Base stack:** `cd infra/staging`, copy `backend.hcl.example` and `terraform.tfvars.example`, then
   `terraform init -backend-config=backend.hcl && terraform plan && terraform apply`. Expect only additions.
3. **One release image:** copy the tag the current demo runs from Argus Prod's registry into Argus Staging's
   (`docker pull` / `docker tag` / `docker push`, `linux/arm64`, both `uptimo-server` and `uptimo-web`).
4. **Demo machine:** `cd infra/demo` with a **new** `backend.hcl` (bucket from step 1, key `demo/terraform.tfstate`) and
   `terraform.tfvars` with `zone_name = "demo.uptimo.parallaxindia.com"`, `deploy_role_name = "argus-staging-deploy"`, `image_tag` = the tag from step 3.
   Apply. The new demo answers at its own `sslip.io` address first; check it there before any DNS change.
5. **Cut the address over** (demo only, Cosmos untouched): in Argus Prod's zone, in **one** change batch, delete the
   `demo` and `*.demo` A records and create an NS record `demo.uptimo.parallaxindia.com` with the four name servers
   from step 2's output. Then restart Caddy on the new machine so it gets its certificates. Old demo links keep working;
   the switch takes up to the records' TTL (300 s).
6. **Trials:** list them on the old machine first (`reset.sh trial list`). Recreate each live one on the new machine
   with the same `--slug` and `--days` left. Its password changes, so the prospect needs the new one.
7. **Pipeline:** GitHub secret `AWS_STAGING_ROLE_ARN` = step 2's `deploy_role_arn`, then merge the staging-first
   `deploy.yml`.
8. **After a week of the new demo working:** `terraform destroy` the old demo with its old state (bucket
   `uptimo-tfstate-067506874684`, key `demo/terraform.tfstate`), after Nimish's yes.

**Undo**, until step 8: re-create the two A records in Argus Prod's zone pointing at the old demo's address and delete
the NS record. The old machine is untouched until step 8.

## Left to do in Argus Prod

- **Cosmos runs as `APP_ENV=staging` today** (25 Dec check): the secret holds no `APP_ENV`, and
  `infra/instance/refresh-env.sh` falls back to the secret's id, which ends `/staging`. Fix: add
  `APP_ENV=production` to the secret and re-deploy the running tag (one restart). Effects: the sample AI answers stop
  (production never uses the fake provider; no AI key is set), and the data commands (`import:bhavin`, `pm:dates`,
  `cutover:import` and the rest) need `--production-confirm` against Cosmos. The commands in `infra/STAGING.md` that pass
  `APP_ENV=staging` are for the old account and must not be used against Argus Prod.
- **The secret keeps its name `uptimo/staging`.** Renaming it changes the server's user data, and
  `user_data_replace_on_change` would replace the Cosmos machine. The name is a label; `APP_ENV` is what counts.
  Likewise the log group `/uptimo/staging/server` keeps its name (renaming starts an empty one). The record
  `cosmos.staging.uptimo` goes.
- The old account 118167167649 (another organisation) still runs the stopped Cosmos stack. Its final database copy is in
  Argus Prod's backups bucket under `archive/old-account-118167167649/` (restored and checked 25 Dec: 6,451 tickets).
  Closing it needs Nimish's yes and its owner's sign-in.
- Owner emails: AWS refuses changing a "project" account's root email through the API; the current owner signs in as
  root to each account (Account, Actions, Update email address and password).
