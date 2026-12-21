# Moving Argus into the Uptimo AWS account

Nimish, 15 Dec 2026: the product is Uptimo at `uptimo.parallaxindia.com` (Cosmos is one client). Cosmos production and the demo run in a new Uptimo-owned AWS account, not the first account
(`118167167649`, profile `argus`). Region stays Mumbai (`ap-south-1`) for everything (README ground rule 7).

**Layout.** The account Nimish created is the **management** account: billing, the Organization and sign-in only, no
servers. A member account **Uptimo Production** holds Cosmos (`infra/terraform`) and the demo (`infra/demo`, its own
network and database container, no access to production's database or secrets). A test staging, when it comes, goes in
a third account. The demo sits beside production only because it pulls images from that account's registry.

**Not verified:** none of this has been run yet. The first `terraform plan` in the new account is the real test of the
code changes (backend from `backend.hcl`, `site_label`, `db_snapshot_identifier`).

## 1. Secure the root login (console, as root, about 15 minutes)

1. Region picker (top right): **Asia Pacific (Mumbai)**.
2. Account name (top right) → **Security credentials** → **Assign MFA device** → a passkey or an authenticator app. Never
   create root access keys.
3. Account name → **Account** → "IAM user and role access to Billing information" → **Edit** → **Activate**. Add the
   alternate contacts (billing, operations, security) on the same page.
4. Search **AWS Organizations** → **Create an organization** (all features).
5. Organizations → **Add an AWS account** → **Create** → name `Uptimo Production`, an email nobody else uses (for example
   `aws+prod@<your domain>` if your mail accepts `+` addresses). Wait until it shows **Active** (a few minutes; a brand-new
   account can take longer while AWS verifies it).
6. Search **IAM Identity Center** → **Enable** (in Mumbai). **Users** → **Add user** → yourself, with MFA. **Permission
   sets** → **Create** → predefined **AdministratorAccess**. **AWS accounts** → tick both accounts → **Assign users** →
   you → AdministratorAccess.
7. Copy the **AWS access portal URL** (Identity Center dashboard), accept the invite email, sign in there with MFA. Then
   **sign out of root** and keep its password and MFA somewhere safe. From here on, nothing uses root.
8. Billing → **Budgets** → a monthly cost budget with an email alert (a number you would not expect to reach).

## 2. CLI on the Mac

```bash
aws configure sso            # session name: uptimo, start URL: the portal URL, region: ap-south-1
                             # pick the Uptimo Production account, role AdministratorAccess, profile name: uptimo-prod
aws sso login --profile uptimo-prod
aws sts get-caller-identity --profile uptimo-prod     # must show the production account id, not 118167167649
export PROD=<that account id>
```

Work from a second checkout so the first account's Terraform files are never touched:
`git clone https://github.com/nimishshah1989/argus ~/argus-uptimo && cd ~/argus-uptimo`.

## 3. DNS for uptimo.parallaxindia.com

The app reads the first label of the address as the plant: Cosmos is `cosmos.uptimo.parallaxindia.com`. The bare
`uptimo.parallaxindia.com` would ask for a plant called "uptimo": it needs a landing page or a redirect (not built yet).
Each new client is `<client>.uptimo.parallaxindia.com`; today the server serves only the one name in `site_label`, so a
second client needs a Caddy and DNS addition (or a wildcard certificate) first.

Do this a day before the cutover: name-server changes can take hours to spread.

1. Do section 5 up to `terraform init`, then create only the zone:
   `terraform apply -target=aws_route53_zone.main -var db_snapshot_identifier=` (answers `yes`). Then:
   `aws route53 list-hosted-zones-by-name --dns-name uptimo.parallaxindia.com --profile uptimo-prod`, then
   `aws route53 get-hosted-zone --id <zone id> --profile uptimo-prod` lists four name servers.
2. Where `parallaxindia.com` is managed, add an **NS** record for `uptimo` with those four values. Until it resolves, the
   server cannot get its HTTPS certificate (Caddy keeps retrying; it fixes itself once DNS is live).
3. Check: `dig +short NS uptimo.parallaxindia.com` shows the four AWS names.

## 4. Copy the database snapshot across (no outage yet, about 30-60 minutes of waiting)

The first account's database is encrypted with the AWS default key, which cannot be shared. So the snapshot is copied
once with a key we own, shared, and copied again into production.

Rehearse this section once ahead of time without stopping anything, to learn the timings and catch a permissions
problem, then delete the two rehearsal copies (`aws rds delete-db-snapshot`). The real run is at the cutover (section 6),
after the server is stopped. Production's database is built only from the real one.

```bash
# First account (profile argus)
export AWS_PROFILE=argus OLD=118167167649
KEY=$(aws kms create-key --description "uptimo move" --query KeyMetadata.Arn --output text)
cat > /tmp/key-policy.json <<EOF
{"Version":"2012-10-17","Statement":[
 {"Sid":"owner","Effect":"Allow","Principal":{"AWS":"arn:aws:iam::$OLD:root"},"Action":"kms:*","Resource":"*"},
 {"Sid":"prod","Effect":"Allow","Principal":{"AWS":"arn:aws:iam::$PROD:root"},
  "Action":["kms:Decrypt","kms:DescribeKey","kms:CreateGrant","kms:ReEncrypt*","kms:GenerateDataKey*"],"Resource":"*"}]}
EOF
aws kms put-key-policy --key-id "$KEY" --policy-name default --policy file:///tmp/key-policy.json
aws rds create-db-snapshot --db-instance-identifier uptimo-postgres --db-snapshot-identifier uptimo-move
aws rds wait db-snapshot-available --db-snapshot-identifier uptimo-move
aws rds copy-db-snapshot --source-db-snapshot-identifier uptimo-move --target-db-snapshot-identifier uptimo-move-shared --kms-key-id "$KEY"
aws rds wait db-snapshot-available --db-snapshot-identifier uptimo-move-shared
aws rds modify-db-snapshot-attribute --db-snapshot-identifier uptimo-move-shared --attribute-name restore --values-to-add "$PROD"

# Production account: copy it in with production's own key, so nothing depends on the first account
aws rds copy-db-snapshot --profile uptimo-prod \
  --source-db-snapshot-identifier "arn:aws:rds:ap-south-1:$OLD:snapshot:uptimo-move-shared" \
  --target-db-snapshot-identifier uptimo-from-staging --kms-key-id alias/aws/rds
aws rds wait db-snapshot-available --profile uptimo-prod --db-snapshot-identifier uptimo-from-staging
```

(Snapshot names must be new each time: add `-2`, `-3` on a repeat.)

## 5. Build production (Terraform, about 20-30 minutes)

```bash
cd ~/argus-uptimo/infra/terraform
export AWS_PROFILE=uptimo-prod
aws s3api create-bucket --bucket uptimo-tfstate-$PROD --region ap-south-1 --create-bucket-configuration LocationConstraint=ap-south-1
aws s3api put-bucket-versioning --bucket uptimo-tfstate-$PROD --versioning-configuration Status=Enabled
aws s3api put-public-access-block --bucket uptimo-tfstate-$PROD --public-access-block-configuration BlockPublicAcls=true,IgnorePublicAcls=true,BlockPublicPolicy=true,RestrictPublicBuckets=true
cp backend.hcl.example backend.hcl                    # set bucket = "uptimo-tfstate-<PROD>"
cp ~/argus/infra/terraform/terraform.tfvars .         # the first account's settings, then edit:
#   domain                 = "uptimo.parallaxindia.com"
#   site_label             = "cosmos"
#   db_snapshot_identifier = "uptimo-from-staging"
#   keep billing_email and github_sub_prefix as they are
terraform init -backend-config=backend.hcl
terraform plan -out=prod.plan       # read it: everything is "create"; the database says snapshot_identifier
terraform apply prod.plan
```

Then the secrets the first account added by hand (AI, voice, push, erasure key, support keys) are copied across.
`ERASURE_HASH_KEY` must be copied exactly; a new value breaks erasure look-ups on the moved records.

```bash
OLDS=$(aws secretsmanager get-secret-value --profile argus --secret-id uptimo/staging --query SecretString --output text)
NEWS=$(aws secretsmanager get-secret-value --profile uptimo-prod --secret-id uptimo/staging --query SecretString --output text)
jq -n --argjson o "$OLDS" --argjson n "$NEWS" \
  '($o | del(.DATABASE_URL, .MIGRATION_DATABASE_URL, .APP_API_PASSWORD)) + $n + {PUBLIC_BASE_DOMAIN:"uptimo.parallaxindia.com"}' \
  > /tmp/s.json
aws secretsmanager put-secret-value --profile uptimo-prod --secret-id uptimo/staging --secret-string file:///tmp/s.json
rm /tmp/s.json
```

Keep `APP_ENV` as copied (`staging`) for now: `production` changes the AI residency check and makes import commands ask
for `--production-confirm`. Switching it is a separate, deliberate step. A later `terraform apply` that changes the
database address writes a new secret version without these keys: re-run this block after one.

Files (uploads, voice): `aws s3 sync s3://<old files bucket> s3://<new files bucket>` needs a bucket policy on the new
bucket for the first account, or download and upload through the Mac (`aws s3 sync s3://old ./files --profile argus`, then
`aws s3 sync ./files s3://new --profile uptimo-prod`). Bucket names: `terraform output files_bucket` in each checkout.

## 6. Cutover (planned downtime about 1.5-2 hours; pick a quiet hour, Bhavin's app as the paper fallback)

Before the day: sections 1-3 done, section 4 rehearsed, the state bucket made. Not before the 17-18 Dec demo.

1. Stop writes on the first account: `infra/RESTORE.md` section 3 step 1 (`docker compose stop server`), profile `argus`.
2. Section 4 (new snapshot names if the rehearsal ones still exist).
3. Section 5 from `terraform plan` on, then the secrets block and the files copy.
4. GitHub → repository Settings → Secrets → Actions → `AWS_ROLE_ARN` = `terraform output -raw deploy_role_arn` (production).
   From now on every merge to `main` deploys to production. Run it once: `gh workflow run deploy.yml`.
5. Check: `https://cosmos.uptimo.parallaxindia.com/api/v1/health` answers; sign in; ticket count equals the first
   account's (`infra/RESTORE.md` Drill A step 4 prints the counts on both). Phones must open the new address and allow
   notifications again (push is tied to the address).
6. Leave the first account's server stopped and its database untouched for two weeks as the way back. Delete only with
   Nimish's go.

## 7. Demo in the production account (can run before the cutover; needed for 17-18 Dec)

The demo does not wait for production's move. It needs only the two image repositories and one release in them.

```bash
# first: the state bucket, backend.hcl, terraform.tfvars and terraform init from section 5
cd ~/argus-uptimo/infra/terraform && export AWS_PROFILE=uptimo-prod
terraform apply -target=aws_ecr_repository.server -target=aws_ecr_repository.web -var db_snapshot_identifier=
# Copy one release from the first account (no build needed; Docker Desktop running on the Mac)
TAG=<commit sha that staging runs now>      # GitHub → Actions → latest green "deploy" run
OLDREG=118167167649.dkr.ecr.ap-south-1.amazonaws.com NEWREG=$PROD.dkr.ecr.ap-south-1.amazonaws.com
aws ecr get-login-password --profile argus | docker login -u AWS --password-stdin $OLDREG
aws ecr get-login-password --profile uptimo-prod | docker login -u AWS --password-stdin $NEWREG
for r in uptimo-server uptimo-web; do
  docker pull --platform linux/arm64 $OLDREG/$r:$TAG && docker tag $OLDREG/$r:$TAG $NEWREG/$r:$TAG && docker push $NEWREG/$r:$TAG
done
```

Then `infra/DEMO.md` "First time in a new account" steps 3 and 4 (its steps 1 and 2 are done above and in section 5),
with `image_tag = $TAG`. The address is printed by `terraform output demo_url` (an sslip.io name); a
`demo.uptimo.parallaxindia.com` record can be added to the zone later, since the `demo.` label already picks the demo
company. Reset it on the morning of the demo: `sudo /opt/demo/reset.sh` through Session Manager.

## How releases reach each place

| Place               | Gets a new release when                                                                                     |
| ------------------- | ----------------------------------------------------------------------------------------------------------- |
| Production (Cosmos) | Every merge to `main`, automatically (deploy.yml, the role in `AWS_ROLE_ARN`)                               |
| Demo                | Only when someone runs `sudo /opt/demo/update.sh <commit>` on it. Pinned so a bad merge cannot break a demo |
| First account       | Nothing after step 6.4                                                                                      |

### Proposed next: a test staging so production only gets checked releases

Today a merge goes straight to Cosmos. That is the one weak point once a real plant depends on it. Proposal (not built):

- **Test staging** in a third account (`Uptimo Non-prod`), built like the demo: one small server, database in a container,
  invented data only (never Cosmos's records), roughly the demo's cost. Every merge to `main` deploys here automatically.
- **Production** moves only when someone presses **Run workflow → promote** on a release that staging has run, with
  Nimish as the required approver (a GitHub environment rule). Rollback stays the same button with the previous release.
- **Demo** stays pinned and is moved by hand before a demo.

Worth it only if someone actually clicks through staging before promoting; if nobody will, it just delays fixes. Build it
after the 17-18 Dec demo: about a day (deploy.yml split into staging and production jobs, the staging stack from
`infra/demo`, a second deploy role).
