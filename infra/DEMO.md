# The demo company

An invented plant, "Demo Precision Works" (tenant `demo`), for showing Argus to a prospect. No row, name or text in it is
copied from a customer. Its statistical shape (fault mix, how long repairs take, weekday and season rhythm, how much a few machines
dominate) is taken from a real plant's aggregates in `apps/server/src/seed/demo-shape.json`: shares and quantiles only,
no row, name or free text (the plant's short maintenance category codes, such as E and M, are shared industry labels). Re-derive with `node tools/demo-shape-extract.mjs`. Code: `apps/server/src/seed/demo-{data,breakdowns,load}.ts` for the company and its history, `demo-live*.ts` for the live state, command `tools/demo-company.ts`.

## The one rule

**The demo company lives in a database of its own.** It is never created beside a real plant (Nimish, 14 Dec 2026:
staging becomes production). The command enforces it three ways:

- it refuses a database that holds any other company (besides prospects' trials of the demo, below), and changes nothing;
- it refuses `APP_ENV=staging` and `APP_ENV=production`;
- it refuses a database that is not on this machine unless `--allow-remote` is passed.

## Commands

```bash
MIGRATION_DATABASE_URL=<owner login> DATABASE_URL=<app login> DEMO_PASSWORD=<8+ characters> pnpm demo:create
MIGRATION_DATABASE_URL=<owner login> DATABASE_URL=<app login> DEMO_PASSWORD=<8+ characters> pnpm demo:reset
```

- `demo:create` builds the company in an empty, migrated database. If it already exists it stops and changes nothing.
- `demo:reset` deletes the demo company and builds it again. Run it before every demo: anything typed during the last
  one is gone, and the twelve months end yesterday again.
- `--as-of YYYY-MM-DD` builds it for another day. The same day always gives exactly the same company.

## What is in it

| What           | How many                                                                                                                                                                             |
| -------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Machines       | 36: 26 CNC, 4 conventional, 2 washing, 3 compressors, 1 generator, in four cells and a utility yard                                                                                  |
| People         | 19 logins: maintenance head, 2 supervisors, 7 technicians, 6 operators, plant head, admin, live board                                                                                |
| Breakdowns     | about 530 closed tickets over twelve months, each with problem, action, response and repair time; a spare where one was used                                                         |
| Open tickets   | 7 on the worst machines: just raised, in progress, handed over, in progress on a critical machine, waiting for a spare, at the vendor, overdue                                       |
| SLA targets    | the four severities, so open tickets run a clock; the two worst machines are criticality A                                                                                           |
| Spares         | 20 parts with code, unit, price in rupees, stock as of yesterday and a minimum; every name the history uses is in it; 4 are below minimum, 4 critical; a spare issued on an open job |
| PM plans       | 36, one per machine; a few are due and a few are late on any day; CNC plans also take three readings (backlash X and Z, spindle run-out)                                             |
| PM visits done | about 85 over the last six months, each closed with the tick list (a few with a point left undone) and, on CNC machines, the readings                                                |
| PM dates       | 12 over the next 45 days: proposed, notified, confirmed and locked (the locked ones have a lead and a helper)                                                                        |
| Dashboards     | one shared board, "Morning view", owned by the maintenance head and shared with supervisors and the plant head                                                                       |
| Roster         | two shifts, each maintenance person on one                                                                                                                                           |

The logins are the first names in lower case (`tarak` is the maintenance head, `admin` the administrator, `board` the
live board), all with `DEMO_PASSWORD`. A few machines break down far more than the rest, and breakdowns fall over the
year, so the worst-machine and trend screens have something to say.

## How the live state is made

After the history loads, `demo-live.ts` signs the demo's own people in and calls the app's routes in-process (the
same code the phone uses), so events, SLA clocks, severity, figures, notifications and the audit trail are real. It
needs the app, so `demo:create` and `demo:reset` pass it in (`createDemo` takes `live: true` and `pools.buildApp`;
without them only the history is built, which is what the history tests use). Times count back from the machine's
clock when the command runs: the open tickets are "reported" hours ago, PM dates are counted from today. Build it
close to the day you pass in `--as-of` (the nightly reset uses today).

Two things are done with a service call, not a route, because a phone cannot do them: the open tickets are aged by an
administrator's correction of the report time, and the PM visit history is raised in the past and closed by a
technician with the stated times.

## Prospect trials

A prospect who wants to try Argus for a few days gets **a copy of the demo company of their own**, beside the demo on
the same server and database: the same invented plant, history and live state, under the prospect's name, at its own
address, with its own password. Nothing they type is seen by anyone else (each trial is its own company, kept apart by
the same row security that keeps real plants apart), and the nightly demo reset does not touch it.

- **Make one** (through SSM on the demo instance, about 2 minutes):
  `sudo /opt/demo/reset.sh trial new "Acme Forgings" --days 3` (3 days is the default, 30 the most; `--slug acme` picks
  the address label, else it comes from the name). It prints the address
  (`https://acme-forgings.demo.uptimo.parallaxindia.com`), the main logins and one fresh password. The logins do not
  ask for a new password at first sign-in, because the prospect's people share the one they are sent.
- **Ends by itself.** Its logins work through the last day (India time). At the nightly reset after it, the company
  is suspended: sign-in on its address says "Unknown company" and every open session ends. At the next nightly reset
  it is **deleted with everything in it**. Nothing accumulates.
- **Extend:** `sudo /opt/demo/reset.sh trial extend acme-forgings --days 2` adds days to its last day (or from yesterday,
  if it has passed); a suspended trial that is not yet deleted opens again. **End now:** `trial end acme-forgings`.
  **See all:** `trial list`.
- **How it is kept apart from real data:** a trial's `tenant.plan` is `trial:<last day>` (the tenant row is the
  owner login's alone, so nobody signed in can move the date). `demo:create`, `demo:reset` and `trial new` accept a
  database that holds only the demo and trials, and still refuse one that holds any other company.
- **Addresses:** one wildcard DNS record, `*.demo.uptimo.parallaxindia.com`, points at the demo's Elastic IP
  (`aws_route53_record.demo_trials`), so a new trial needs no DNS change. Caddy answers only the names of live
  trials: `reset.sh` writes them into `SITE_ADDRESS` (the demo's own names are kept as `BASE_SITE_ADDRESS` in
  `/opt/demo/.env`) and recreates Caddy, which gets a certificate for each new name.
- **Load:** each trial is one more 36-machine plant whose nightly jobs run on the same small machine. A handful at a
  time is fine; watch the instance if there are ever more than about five at once.
- **Lost if the machine is replaced:** a `terraform apply` that changes user data replaces the instance and its
  database. Run `trial list` first and re-make any live trial after.
- Code: `apps/server/src/seed/demo-trials.ts` (slug, password, extend, end, nightly sweep), command
  `tools/demo-trial.ts` (`pnpm demo:trial`), tests `apps/server/test/demo-trials.test.ts`.

## What it does not have yet

- **No chat and no planner positions.** The `thread`, `message` and `position` tables exist (migration 0017) but the
  server has no module, route or published interface for them, and the boundary check forbids writing them from a seed.
  Add them when their modules merge.
- **No missed PM visit.** A planned date can only be missed by letting its day pass, and the app cannot date a PM in the
  past. The history shows done visits, a few with a point left undone.
- **Waits are young.** The phone cannot back-date a pause, so a job "waiting for a spare" has waited since the build,
  though the stop itself is hours old.
- **Every breakdown closes at the same two times of day** (two hours into its shift), like any imported history. A
  time-of-day chart will look flat.
- **The worst machines already have a ticket open.** One breakdown per machine: raise the live one on a machine that
  is not on the board.
- **Jobs queue for the demo server.** Building the live state queues the same background jobs real use does (SLA
  clocks, messages); they run when the demo server's worker starts, so an overdue ticket escalates as it would in a plant.

## Where it runs

> While AWS blocks Argus Staging (from 1 Jan 2027), a stand-in of this same demo can run in Argus Prod: `infra/DEMO-FALLBACK.md` (ADR 0462).

On a demo server of its own, **never staging** (staging becomes production). Terraform in `infra/demo/`, its own state
file (`demo/terraform.tfstate`), its own network and its own database (a container on the machine; no RDS). One
`t4g.small` in ap-south-1, in the new Uptimo AWS account (Nimish, 15 Dec: not the current account). It pulls the same release images as staging from the registry and
runs the one release named in `image_tag`.

- **Address:** `https://demo.uptimo.parallaxindia.com` (the `demo.` label picks the demo company; variable `domain`),
  also still `https://demo.<elastic ip with dashes>.sslip.io`. Printed by `terraform output demo_url`. The A record sits in
  the `uptimo.parallaxindia.com` Route 53 zone, delegated from GoDaddy (parallaxindia.com's DNS host). After any DNS
  change, restart Caddy (`docker compose restart caddy`): a certificate request that failed on a missing name is not
  retried soon.
- **Changing the address is a rebuild:** it changes user data, so `terraform apply` replaces the machine (back on
  `image_tag`, demo company rebuilt by the first reset). For no downtime, edit `SITE_ADDRESS` in `/opt/demo/.env`
  (keep it quoted) and run `docker compose up -d caddy`.
- **Nightly reset:** a systemd timer rebuilds the company at 21:00 UTC (02:30 India) and two minutes after every boot.
  Whatever was typed during a demo is gone by morning, and the twelve months end yesterday again.
- **Reset now (before a demo):** through SSM Session Manager on the instance, `sudo /opt/demo/reset.sh` (about 2 minutes).
- **Releases arrive by themselves (ADR 0190):** every main deploy moves the demo to the same release right after Cosmos
  succeeds (`deploy.yml`, job `demo`), ships these scripts, migrates, restarts on the new release and checks the health commit. It does **not** rebuild
  the demo company: a rebuild deletes every sign-in and every ticket id, which signed people out mid-demo on 22 Dec.
  Changes to the demo's invented data show from the next nightly reset (or reset by hand).
  By hand: `sudo /opt/demo/update.sh <commit sha>`.
  not break tomorrow's demo.
- **Voice notes (Sarvam):** the reset copies the SecureString `/argus-demo/sarvam-api-key` into the server's
  `SARVAM_API_KEY`, and the demo company has voice consent. Without the parameter the floor mic uses the phone's own
  recogniser. Set it once, kept out of Terraform state: `aws ssm put-parameter --type SecureString --name
/argus-demo/sarvam-api-key --value <key>`, then reset.
- **Logins:** `aws ssm get-parameter --with-decryption --name /argus-demo/demo-password --query Parameter.Value --output text`
  (AWS_PROFILE=argus). One password for every login; names in `docs/DEMO-SCRIPT.md`.
- **Cost:** roughly 20 US dollars a month (approximate, check the AWS calculator): instance about 13 to 15, 20 GB disk
  about 2, public IPv4 address about 4. Stop the instance between campaigns to pay only for disk and address.
- **Not verified yet:** `infra/demo/` has been formatted but not planned or applied (no AWS access from the build
  sandbox). The first `terraform plan` and the first boot are the real test.
- **AI (ADR 0380, 0381, 0383):** the reset switches Amazon Bedrock on only when `/argus-demo/bedrock-api-key`,
  `/argus-demo/ai-price-input` and `/argus-demo/ai-price-output` (US dollars per million tokens, from Bedrock's price
  page) are all set. That one key serves plate photos (Qwen3-VL in Mumbai), the online model lookup (Amazon Nova with
  Web Grounding, make and model only) and every other AI feature. No Anthropic key is used. The lookup signs its calls
  with its own access key (`/argus-demo/lookup-access-key-id` and `/argus-demo/lookup-secret-access-key`, IAM user
  `uptimo-lookup`, policy `uptimo-bedrock-runtime`, replaced every 90 days), because the organisation's region rule
  denies Bedrock keys in the US. The invented demo company has AI
  consent; trials do not. Set each from a hidden prompt, never in a file or on a command line: `read -rs v; printf %s
"$v" | aws ssm put-parameter --type SecureString --overwrite --name /argus-demo/bedrock-api-key --value
file:///dev/stdin; unset v`, then reset.
- **Not set:** push notifications have no keys on the demo.

### First time in a new account

Nothing in `infra/demo/` depends on staging: no shared state bucket, network or secret. A fresh account needs four
one-time steps, run with an admin profile for that account (`export AWS_PROFILE=<new account profile>`):

1. **State bucket** (once per account, shared with the staging stack later):
   `aws s3api create-bucket --bucket uptimo-tfstate-<account id> --region ap-south-1 --create-bucket-configuration LocationConstraint=ap-south-1`,
   then turn on versioning and block public access on it (`put-bucket-versioning`, `put-public-access-block`).
2. **Images in the account's registry.** The demo pulls `uptimo-server:<tag>` and `uptimo-web:<tag>` from this
   account's ECR. If staging's stack is not in this account yet, create the two repositories
   (`aws ecr create-repository --repository-name uptimo-server --image-tag-mutability IMMUTABLE`, same for
   `uptimo-web`) and push one release built from `infra/server.Dockerfile` and `infra/web.Dockerfile` for `linux/arm64`.
   When staging's terraform later moves here, import these two repositories into it rather than creating them again.
3. **Files:** `cp backend.hcl.example backend.hcl` and `cp terraform.tfvars.example terraform.tfvars`, fill both in.
4. **Apply:** `terraform init -backend-config=backend.hcl && terraform plan && terraform apply`. Terraform makes the
   network, the machine, its role and the three `/argus-demo/*` passwords in Parameter Store; there is nothing to
   create by hand in SSM. The first build of the company runs two minutes after boot.

Then read the address with `terraform output demo_url` and the login password with `terraform output password_command`.
