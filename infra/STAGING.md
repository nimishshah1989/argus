# Staging: bring it up, load Cosmos, test the alarms, roll back

Terraform binary: `.tools/bin/terraform` on Nimish's Mac (the sandbox builder used `/tmp/tf/terraform`).
Not yet run on AWS: parts 1 and 2 were written without access to the account. Follow them in order and paste back what
each step asks for; the first run is also the test of this page. A step that fails: stop, paste the last 30 lines, do not retry blindly.

Every command is typed in Terminal on Nimish's Mac, from the `argus` folder, after:

```bash
git checkout main && git pull
export AWS_PROFILE=argus AWS_REGION=ap-south-1
```

## 1. First deploy checklist (once)

| #   | Do this (one command)                                                                                                                                                                                                                                                                                                                                                                                                                                     | Success looks like                                                                                                                                                                                                                                          | Paste back                                        |
| --- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------- |
| 1   | `cd infra/terraform && ../../.tools/bin/terraform plan -out=staging.plan`                                                                                                                                                                                                                                                                                                                                                                                 | A last line `Plan: 7 to add, 1 to change, 0 to destroy` (backup bucket, longer backup window)                                                                                                                                                               | that line. **If it says any "to destroy", stop.** |
| 2   | `../../.tools/bin/terraform apply staging.plan`                                                                                                                                                                                                                                                                                                                                                                                                           | `Apply complete!`                                                                                                                                                                                                                                           | the `Apply complete!` line                        |
| 3   | `aws rds describe-db-instances --db-instance-identifier uptimo-postgres --query 'DBInstances[0].[BackupRetentionPeriod,PendingModifiedValues.BackupRetentionPeriod]' --output text`                                                                                                                                                                                                                                                                       | `7 14` (the 14-day window is booked and starts in the next maintenance window, no restart) or `14 None` (already in effect)                                                                                                                                 | the two values                                    |
| 4   | `aws rds create-db-snapshot --db-instance-identifier uptimo-postgres --db-snapshot-identifier uptimo-before-0009`                                                                                                                                                                                                                                                                                                                                         | a block of text ending `"Status": "creating"`                                                                                                                                                                                                               | nothing                                           |
| 5   | `aws rds wait db-snapshot-available --db-snapshot-identifier uptimo-before-0009`                                                                                                                                                                                                                                                                                                                                                                          | the command sits for 1 to 10 minutes, then returns to the prompt with no message                                                                                                                                                                            | the word "done" once the prompt is back           |
| 6   | `gh secret set AWS_ROLE_ARN --body "$(../../.tools/bin/terraform output -raw deploy_role_arn)"`                                                                                                                                                                                                                                                                                                                                                           | `✓ Set Actions secret AWS_ROLE_ARN`                                                                                                                                                                                                                         | that line                                         |
| 7   | `gh variable set BACKUP_BUCKET --body "$(../../.tools/bin/terraform output -raw backup_bucket)"` then `cd ../..`                                                                                                                                                                                                                                                                                                                                          | `✓ Created variable BACKUP_BUCKET`                                                                                                                                                                                                                          | that line                                         |
| 8   | `gh workflow run deploy.yml` then `gh run watch` (pick the `deploy` run with the arrow keys and Enter)                                                                                                                                                                                                                                                                                                                                                    | the run ends with a green tick; its log ends `deployed <a long code>`                                                                                                                                                                                       | the last line of the log, or the red error        |
| 9   | `curl -s "$(cd infra/terraform && ../../.tools/bin/terraform output -raw site_url)/api/v1/health"`                                                                                                                                                                                                                                                                                                                                                        | `"status":"ok"`, the commit just deployed, and `"migrations":{"applied":15,"expected":15}`                                                                                                                                                                  | what it printed                                   |
| 10  | `gh workflow run backup.yml` then `gh run watch`                                                                                                                                                                                                                                                                                                                                                                                                          | green tick with a `dump ok: s3://uptimo-…-backups/dumps/uptimo-….dump (… bytes)` line, **or red with `STOP: this login is subject to row security`: on RDS that is expected, not a fault (the master login cannot take a full dump). Carry on with part 2** | the last line of the log, either way              |
| 11  | `IID=$(cd infra/terraform && ../../.tools/bin/terraform output -raw server_instance_id); CID=$(aws ssm send-command --instance-ids "$IID" --document-name AWS-RunShellScript --parameters 'commands=["grep -c ROUTER_DATABASE_URL /opt/uptimo/migrate.env /opt/uptimo/app.env"]' --query Command.CommandId --output text); sleep 15; aws ssm get-command-invocation --command-id "$CID" --instance-id "$IID" --query StandardOutputContent --output text` | exactly two lines: `/opt/uptimo/migrate.env:1` and `/opt/uptimo/app.env:0`                                                                                                                                                                                  | the two lines                                     |
| 12  | In a browser: a free monitor (for example uptimerobot.com) on the `site_url` address plus `/api/v1/health`, every 5 minutes, alert to the `billing_email` address                                                                                                                                                                                                                                                                                         | the monitor shows "Up"                                                                                                                                                                                                                                      | "monitor set up"                                  |

Notes on the steps:

- **Step 1** also creates the weekly backup bucket and books a 14-day point-in-time window (it was 7). RDS makes that change in its next
  maintenance window; nothing restarts, and until then the window is 7 days (step 3 shows both numbers).
- **Step 10 and the backups:** the backup that matters is **point-in-time recovery plus RDS snapshots** (the first snapshot is step 4).
  The weekly dump is a bonus that RDS may refuse; if it does, the run goes red once a week and nothing else is affected. GitHub also pauses
  scheduled workflows in a repository with no activity for 60 days, so check the date of the last dump in `docs/plan/restore-drill-log.md` now and then.
- **Step 4** is the safe point before the first migration. Migration 0009 re-checks every key on the history tables and takes
  short exclusive locks. On staging's first deploy the database is empty, so this is instant and the "maintenance window" is any
  time nobody is testing. On the production cutover (ticket 28) it is a real window.
- **Step 8** the first deploy may stop at "migration failed" if RDS refuses something the tests could not try (master-user roles, the job
  queue, `pgcrypto`). Nothing is replaced when that happens; paste the log and the orchestrator fixes it. The linux/arm64 image build
  runs under emulation; the job limit is 45 minutes (a pre-migration database snapshot can take up to 20 of them).
- **Step 11** proves the operator password (`ROUTER_DATABASE_URL`) sits in `migrate.env` only, a file the server never reads
  (`infra/docker-compose.yml` hands the server `app.env` alone).
- **Step 9** if HTTPS has no answer after 10 minutes, see "If HTTPS does not come up" below.

## 2. Load Cosmos's real plant and 275 tickets (once, after part 1 is green)

Two commands, in this order: `pnpm seed:cosmos` (the plant, machines, 26 people with logins) then `pnpm import:bhavin` (the tickets).
Both run on the Mac against staging's database through a tunnel; the database is not reachable from the internet and the real
files stay on the Mac. You need Node 24, `pnpm`, `jq` and the AWS Session Manager plugin
(`brew install --cask session-manager-plugin`; unverified on this Mac).

**Terminal 1** (leave it open the whole time; it prints "Waiting for connections"):

```bash
IID=$(cd infra/terraform && ../../.tools/bin/terraform output -raw server_instance_id)
DBHOST=$(aws rds describe-db-instances --db-instance-identifier uptimo-postgres --query 'DBInstances[0].Endpoint.Address' --output text)
aws ssm start-session --target "$IID" --document-name AWS-StartPortForwardingSessionToRemoteHost   --parameters "{\"host\":[\"$DBHOST\"],\"portNumber\":[\"5432\"],\"localPortNumber\":[\"15432\"]}"
```

**Terminal 2**, from the `argus` folder:

```bash
pnpm install
SECRET=$(aws secretsmanager get-secret-value --secret-id uptimo/staging --query SecretString --output text)
export OWNER_URL=$(jq -r .MIGRATION_DATABASE_URL <<<"$SECRET" | sed -E 's#@[^/]+/#@localhost:15432/#')
export APP_URL=$(jq -r .DATABASE_URL <<<"$SECRET" | sed -E 's#@[^/]+/#@localhost:15432/#')
aws rds create-db-snapshot --db-instance-identifier uptimo-postgres --db-snapshot-identifier uptimo-before-cosmos-load
aws rds wait db-snapshot-available --db-snapshot-identifier uptimo-before-cosmos-load
```

Then the two loads. First choose the first-sign-in password for all 26 people; the prompt does not echo what you type, and it
never lands in the shell history, the repo or a chat:

```bash
read -s -p "First sign-in password: " SEED_INITIAL_PASSWORD; export SEED_INITIAL_PASSWORD; echo
APP_ENV=staging DATABASE_URL="$OWNER_URL" SEED_PEOPLE_FILE=docs/discovery/real-2026-11-13/live/users.json pnpm seed:cosmos
git checkout docs/plan/seed-report.md
APP_ENV=staging DATABASE_URL="$APP_URL" pnpm import:bhavin docs/discovery/real-2026-11-13/live/tickets-export.json --tenant cosmos
```

What success looks like:

- The seed prints `machines: 192`, `people: 27`, `logins: 26`. (The `git checkout` line throws away the report file it rewrote.)
- The import prints one line of JSON containing `"status":"done"`, `"tickets":275`, `"imported":275`, `"skipped":0` and `"unexplained":0`.
  It also prints `pendingPeople`: how many names in Bhavin's tickets matched nobody on the people list (see below). Paste back the whole line.
- Checked on a copy of the real files the same way (local database): 275 tickets, 889 events, 250 work segments, 115 reports, `unexplained: 0`, 9 pending people with
  `users.json` as the people list. About 31 appear when Bhavin's short names ("Asha K") meet a list of full names; the exact number does not matter.
- On a phone: open `site_url`, sign in as an admin from the people list with the password you chose, and the desk Open list shows the tickets.

Running either command a second time is safe: the import skips what it already holds, and the seed **refuses** (`seed: Cosmos already
holds 275 tickets, 1 import batch, 2 audit rows; nothing was changed`) instead of wiping the plant. It refuses when Cosmos holds any ticket, any import
batch (an undone one is the proof of the undo) or any audit line, and whatever status Cosmos has. The seed also refuses on staging without `SEED_PEOPLE_FILE`, so the
fake test people can never be loaded here.

### Add the PM plans to a Cosmos that was seeded without them

A Cosmos seeded before migration 0015 has no PM plans (the seed skips them on an older schema), so the PM calendar is
empty. `pnpm seed:pm-plans` adds the workbook's 125 half-yearly plans to the machines that have none and touches
nothing else; a machine that already has a plan keeps it, so a second run adds nothing. With the tunnel and
`OWNER_URL` from above:

```bash
APP_ENV=staging DATABASE_URL="$OWNER_URL" pnpm seed:pm-plans --dry-run
APP_ENV=staging DATABASE_URL="$OWNER_URL" pnpm seed:pm-plans
```

The dry run prints the counts and writes nothing. Success on an empty staging reads
`PM plans in the workbook 125; added 125; kept (machine already had a plan) 0; unknown machine 0`. Settings cannot delete a plan
(it can only switch one off), so take a database snapshot just before the real run; restoring it is the way back.

To take the load back out (the whole batch, one command; needs the `batchId` from the import line):

```bash
ROUTER_DATABASE_URL="$OWNER_URL" APP_ENV=staging pnpm import:undo <batchId> --tenant cosmos --operator nimish
```

**The pending people.** Names in Bhavin's tickets that match nobody on the people list become "pending" people (a person row marked
pending, kind production), so no ticket loses its name. **No screen or command merges them yet:** the people screen is ticket 21, and
merging touches ticket history, which the database now protects, so it needs its own design (decision for Nimish at the gate).
Until then they stay as short names on old tickets and do not block anything you try on the phone. Do not edit them in the database by hand.

## 3. Load the breakdown history (ticket 69d, ADR 0058)

The job `history-load` (Actions tab, or `gh workflow run history-load.yml`) runs on the instance over SSM: an RDS snapshot
`uptimo-pre-history-<UTC time>` first (no snapshot, nothing loaded), then the `analytics.data-from` date `2026-01-01` and the
2026 breakdown log (1,283 rows). Running it again adds nothing. Its log prints the history count per month and the A1 BD %
month row, before and after, the import batch id and the snapshot name.

**The 2022–2025 workbooks (once, from the `argus` folder on the Mac).** Put the workbook files (`.xlsx`, each with its year in
the file name) in one folder, for example `~/Desktop/legacy`, then:

```bash
export AWS_PROFILE=argus AWS_REGION=ap-south-1
aws s3 cp --recursive ~/Desktop/legacy "s3://$(gh variable get BACKUP_BUCKET | sed 's/-backups$/-files/')/legacy/"
gh workflow run history-load.yml -f legacy=true
```

The files go to the private files bucket's `legacy/` folder (today `s3://uptimo-dc5da8a0-files/legacy/`), never to the repo.
Sub-folders such as `legacy/2022/` are fine. The job copies them to a temporary folder on the instance, loads each year with
`tools/load-legacy.ts` and deletes the folder whatever happens. To take a load back: `import:undo <batchId>` per batch (part 2), or
restore the snapshot (`infra/RESTORE.md`).

## 4. Bring Cosmos level with Bhavin's Excel export (`pnpm cutover:import`)

One command reads his "Export all" workbook (18 tabs) and adds what Cosmos lacks: machines, cell moves, the typed breakdown rows and the phone breakdowns under his own `BD-` numbers. It never deletes or edits a
row, so running it twice adds nothing the second time. The workbook holds real names: keep it outside the `argus` folder
(for example `~/Desktop/cosmos-export.xlsx`), never in the repo, a PR or a chat.

With the tunnel, `OWNER_URL` and `APP_URL` from part 2, in this order:

```bash
aws rds create-db-snapshot --db-instance-identifier uptimo-postgres --db-snapshot-identifier uptimo-before-cutover-import
aws rds wait db-snapshot-available --db-snapshot-identifier uptimo-before-cutover-import
APP_ENV=staging DATABASE_URL="$APP_URL" pnpm cutover:import ~/Desktop/cosmos-export.xlsx --tenant cosmos
APP_ENV=staging DATABASE_URL="$APP_URL" pnpm cutover:import ~/Desktop/cosmos-export.xlsx --tenant cosmos --apply
```

The first `cutover:import` is the dry run: it prints the reconciliation report and writes nothing. Read it before the
second. On the 14 December export it must say, tab by tab: 196 machines, 1,283 typed breakdown rows, 349 phone rows =
335 tickets, 15 cell moves. "Already held" is what Cosmos has under the same key; "to add" is what `--apply` writes. On a Cosmos that already
holds the typed rows (part 3, or an earlier load of the same record ids) they read `1283 already held; 0 to add`. The
report prints counts, machine codes, record ids and ticket numbers only.

What `--apply` prints at the end:

- `typed rows: batch <id> done | imported N ...` and `phone tickets: batch <id> done | imported N ...`. Keep both batch
  ids: each kind is its own batch, so either can be taken back alone with `import:undo` (part 2).
- `APPLIED: a second run would add nothing.` is success. `APPLIED WITH GAPS` means a row was refused: paste the lines.

How a row is matched (so nothing loads twice):

| Row                 | Held when                                                                                   |
| ------------------- | ------------------------------------------------------------------------------------------- |
| machine             | Cosmos has the machine code                                                                 |
| cell move           | Cosmos has a move with the same machine, day, from cell and to cell                         |
| typed breakdown row | an import batch holds its record id (`bd_...`)                                              |
| phone breakdown     | a ticket has his number (`BD-0035`), or an import batch holds its record id (`bd_live_...`) |

Four things it does not do, each printed in the report:

- **It undoes nothing.** A row Cosmos already holds stays exactly as it is, whatever names it carries. To reload a
  batch, undo it first (`import:undo <batchId>`, part 2), then run this command: its rows are then "to add".
- **A phone ticket holds one report.** 14 tickets have two rows in the 14 December log; the second row is not loaded.
- **Follow-up minutes are not carried** (36 tickets): they are derived from a ticket's events, and the workbook has none.
- **A ticket that is open on Cosmos but closed in the workbook is listed, not edited.** Close it on the Desk, or wait for
  the full ticket file from his `/api/export` (part 2 loads it).

### The PM dates of the workbook (`pnpm pm:dates`)

The "PM Plan" tab (form CE-MTN-F-02) holds every planned PM date per machine. `pm:dates` loads them as dated PM visits
(ADR 0095): one plan per machine titled "Preventive maintenance (CE-MTN-F-02)", carrying the old plan's checklist and
the machine's median gap between dates as its interval. A date marked done loads done; a past date not marked done
loads missed (Nimish, 15 Dec: `--past all`, the default; `--past done` leaves those out); a date from `--today` on loads
proposed, so the daily run sends production its notice inside the notice window. Every other active plan is switched
off, so the old generator stops raising jobs from the 125 seeded plans. A second run adds nothing. With the tunnel and
`APP_URL` from part 2:

```bash
aws rds create-db-snapshot --db-instance-identifier uptimo-postgres --db-snapshot-identifier uptimo-before-pm-dates
aws rds wait db-snapshot-available --db-snapshot-identifier uptimo-before-pm-dates
APP_ENV=staging DATABASE_URL="$APP_URL" pnpm pm:dates ~/Desktop/cosmos-export.xlsx --tenant cosmos --today 2026-12-15
APP_ENV=staging DATABASE_URL="$APP_URL" pnpm pm:dates ~/Desktop/cosmos-export.xlsx --tenant cosmos --today 2026-12-15 --apply
```

On the 14 December export the dry run reads: 129 machines, 435 visits (16 done, 187 missed). The way back is the
snapshot. It does not cancel the old open WR tickets: an admin cancels them on the Desk.

### After the workbook: the full phone tickets from his app (`import:bhavin --keep-held`)

The workbook gives a phone ticket one flat row. His app's `/api/export` file gives the whole ticket: every report, the
event times (so follow-up minutes are derived), and open tickets. Loading it is how the two gaps above close. It needs
a fresh export file from Bhavin's app (an admin login there, or the file itself), saved outside the repo.

```bash
aws rds create-db-snapshot --db-instance-identifier uptimo-postgres --db-snapshot-identifier uptimo-before-phone-pull
aws rds wait db-snapshot-available --db-snapshot-identifier uptimo-before-phone-pull
ROUTER_DATABASE_URL="$OWNER_URL" APP_ENV=staging pnpm import:undo <phone tickets batch id> --tenant cosmos --operator nimish
APP_ENV=staging DATABASE_URL="$APP_URL" pnpm import:bhavin ~/Desktop/tickets-export.json --tenant cosmos --keep-held
```

- The undo takes the flat workbook copies of the phone tickets back, so the pull can load them in full. It refuses if
  any ticket of that batch was touched since the load: nobody edits those history tickets between the two steps.
- Without `--keep-held` the pull stops on the first ticket Cosmos holds with different content and loads nothing. With
  it, such a ticket is left exactly as it is and named in `changedSinceLoad`; a ticket number held by something that is
  not an import is named in `heldElsewhere`. Everything else loads. Read both lists: each entry is a ticket Cosmos and
  his app disagree on, to settle by hand.
- An earlier pull's batch (ids in HANDOFF.md, "Staging data") can stay: its unchanged tickets are skipped as held, its
  changed ones are listed. Undo it first only if his current version should replace it.

### After any load: store the glossary readings (`pnpm glossary:backfill`)

An import writes the workers' words and no reading of them (ADR 0106). The nightly job `glossary.reread` fills the gap
at 03:10 UTC; to have it at once, with the tunnel and `APP_URL` from part 2:

```bash
APP_ENV=staging DATABASE_URL="$APP_URL" pnpm glossary:backfill --tenant cosmos
APP_ENV=staging DATABASE_URL="$APP_URL" pnpm glossary:backfill --tenant cosmos --apply
```

The first is the dry run: rows per field and, per glossary term, how many texts name it and under which spellings
(a line like `leakage: N texts (leakge n, lekage n)`). It prints glossary words and counts only, never a sentence. Read it,
then run the second. It changes no word a worker wrote, needs no snapshot, and a second `--apply` ends with
`Every reading is up to date; nothing to write.`

PM Plan and PM Reports belong to the PM importer; AMC, legal, why-why, settings and the analytics tabs are not loaded.

## 5. Clean rows that are provably not real (`pnpm cleanup:test-rows`)

No raw SQL on this database. The command is a dry run unless `--apply`, deletes nothing, and writes every change to
the audit trail with the operator's name.

```bash
APP_ENV=staging DATABASE_URL="$APP_URL" pnpm cleanup:test-rows --tenant cosmos --operator nimish
APP_ENV=staging DATABASE_URL="$APP_URL" pnpm cleanup:test-rows --tenant cosmos --operator nimish --apply
```

What it does, and nothing else:

- **Coded placeholder people** (`Person 11`, made by an import from the coded fixture) that no row points at are
  switched off (`active = false`). One that anything points at is listed and left alone. People are never deleted:
  the app login cannot delete a person, by design (migration 0009).
- **Import batches stuck "running"** for more than 6 hours (`--stuck-after-hours`) that made no ticket are closed
  as `failed`, and only while no import is in flight (a live import's rows are invisible until it commits; the
  command says so and judges no batch). One that made tickets is listed and left alone. Batches already `failed` or `undone` are already in
  their true final state and are not touched.

What it deliberately does not do:

- **Cancel a test ticket.** An admin cancels it on the Desk with a reason; that is already audited under their own
  login, which is better evidence than a script.
- **Retire the old PM plans and the work requests they raised.** That belongs to the PM importer that replaces
  them, in the same step, so the plant is never without a PM plan.

## 6. People from the on-roll list (`pnpm people:hr`, ADR 0250)

The roll (employee id, name, department, designation) holds real names: keep it and the answers file outside the
`argus` folder. The command needs the owner URL (it moves history rows) and a snapshot first.

```bash
aws rds create-db-snapshot --db-instance-identifier uptimo-postgres --db-snapshot-identifier uptimo-before-people-roll
aws rds wait db-snapshot-available --db-snapshot-identifier uptimo-before-people-roll
DATABASE_URL="$OWNER_URL" pnpm people:hr ~/Desktop/onroll.xlsx --tenant cosmos --operator nimish --cell-phones
DATABASE_URL="$OWNER_URL" PEOPLE_DEFAULT_PASSWORD='<the default>' pnpm people:hr ~/Desktop/onroll.xlsx --tenant cosmos \
  --operator nimish --answers ~/Desktop/onroll-answers.json --cell-phones --apply --production-confirm
```

The dry run lists `waiting` rows: a similar name it will not merge until that employee id is in the answers file
(`{"accept": ["1234"], "reject": ["1235"], "link": {"1235": ["Name as Cosmos holds it"]}, "name": {"1236": "First Last"}}`; `link` folds in a person whose name differs; `name` fixes a name the roll writes surname first). Add `--switch-off-unlisted` and `--former-staff` only once Nimish has said so.
Rollback: restore the snapshot (`infra/RESTORE.md`).

## Bring it up from nothing (Nimish's Mac, once; already done for staging, kept for a rebuild)

1. `export AWS_PROFILE=argus`, then `cd infra/terraform`, then `cp terraform.tfvars.example terraform.tfvars`.
   Set `billing_email`; keep `domain = ""` and `github_repo = "argus"`.
2. `../../.tools/bin/terraform init -reconfigure -backend-config=backend.hcl` (copy `backend.hcl.example`; the first account's bucket is `argus-tfstate-118167167649`), then `../../.tools/bin/terraform plan -out=staging.plan`. Send the
   `Plan: N to add, ...` line to the orchestrator and wait. Then `../../.tools/bin/terraform apply staging.plan`.
3. Confirm the two "AWS Notification - Subscription Confirmation" emails (one from ap-south-1, one from us-east-1).
4. `gh secret set AWS_ROLE_ARN --body "$(../../.tools/bin/terraform output -raw deploy_role_arn)"`
5. Send back `server_public_ip` and `site_url`.
6. Start the first deploy: `gh workflow run deploy.yml`, watch it with `gh run watch`, then open `site_url` and
   `site_url/api/v1/health` (expect `"status":"ok"`, the commit you deployed, and `"migrations":{"applied":15,"expected":15}`).

The first deploy stops at "migration failed" until the RDS migration fix lands (a separate ticket); nothing is
replaced when that happens. The linux/arm64 image build runs under QEMU; its time is unmeasured (job limit 45 minutes).

## What every deploy does for the database and for PDFs

- **Snapshot first.** When `scripts/migrate.ts --pending` says migrations are waiting, `deploy.sh` takes an RDS snapshot named
  `uptimo-pre-<tag>-<time>` and waits for it before migrating (up to 20 minutes). If the snapshot fails, nothing is migrated and the
  running release is untouched. This needs the `server_snapshot` policy in `infra/terraform/backup.tf`: run `terraform apply` once
  before the first deploy that migrates, or that deploy stops at "snapshot ... failed". The step-1 snapshot by hand still stands
  for the very first deploy. Pre-release snapshots are never deleted automatically (the server may not delete them): remove old ones
  by hand when a release has proved itself.
- **A release that fails its checks** (the app does not answer, or `scripts/pdf-smoke.ts` cannot make a PDF in the running
  container) is rolled back to the previous release. If that release had migrated the database, the log says so, names the snapshot,
  and warns that the previous code now runs on the new schema (safe only for additive migrations).
- **`docs/discovery` is not in the server image** (`.dockerignore`) and the server never reads it: only `pnpm seed:cosmos` does, from
  the Mac in part 2.

## Test the alarms

- **Error alarm** (email "ALARM: uptimo-server-errors"):
  `aws logs create-log-stream --log-group-name /uptimo/staging/server --log-stream-name alarm-test`, then
  `aws logs put-log-events` with five `{"level":50,"msg":"alarm test"}` events on that stream. Or
  `aws cloudwatch set-alarm-state --alarm-name uptimo-server-errors --state-value ALARM --state-reason test`.
- **Uptime** (email "ALARM: uptimo-uptime", from us-east-1):
  `aws cloudwatch set-alarm-state --region us-east-1 --alarm-name uptimo-uptime --state-value ALARM --state-reason test`.
  The real test: `aws ssm send-command --instance-ids <id> --document-name AWS-RunShellScript --parameters 'commands=["cd /opt/uptimo && docker compose stop server"]'`,
  wait 3 minutes for the email, then restore with `gh workflow run deploy.yml -f action=deploy -f tag=<current sha>`.
- **Billing**: `aws budgets describe-budget --account-id <id> --budget-name argus-monthly-cost` and
  `aws budgets describe-notifications-for-budget ...`. AWS Budgets cannot be fired on demand, so this alarm is
  checked to exist, not fire-tested. It is the existing USD 150 budget; there is no second one.

If `plan` is denied in us-east-1 (the organisation policy), set `external_uptime_ping = false` and tell the
orchestrator. Point a free outside pinger at `site_url/api/v1/health` instead.

## Roll back

`gh workflow run deploy.yml -f action=rollback` returns to the previous release. No migration runs.

## Check the access is narrow

- `aws iam get-role --role-name uptimo-deploy`: the trust names only `ref:refs/heads/main` of this one repository (by its immutable ids, `github_sub_prefix`).
- `aws iam get-role-policy --role-name uptimo-server --policy-name uptimo-server`.
- `aws ec2 describe-instances --filters Name=tag:Name,Values=uptimo-server --query 'Reservations[].Instances[].MetadataOptions'`:
  `HttpTokens` is `required` and `HttpPutResponseHopLimit` is `1`.

## If HTTPS does not come up

If `docker compose logs caddy` shows an ACME error 10 minutes after the first deploy, set `enable_https = false`
in `terraform.tfvars`, then `plan` and `apply`. Staging then serves plain HTTP. Certificate issuance for
`sslip.io` names is unverified.

## Troubleshooting

- InsufficientInstanceCapacity: set `server_az_suffix = "c"` (or b), then plan and apply.

## Old audit lines (not before November 2029)

Audit lines older than 3 years are removed by one operator command; nothing can be that old before then. The two proof lines
(`person.erase`, `tenant.offboard`) are never removed. It runs on the owner login (`MIGRATION_DATABASE_URL`, the same one the
migrations use), through the tunnel of part 2. Without `--confirm` it only counts:

```bash
MIGRATION_DATABASE_URL="$OWNER_URL" pnpm audit:purge --operator nimish
MIGRATION_DATABASE_URL="$OWNER_URL" pnpm audit:purge --operator nimish --confirm
```

## Spare names from the old reports (`pnpm spares:collect`)

The breakdown reports loaded in parts 3 and 4 carry spare names as typed text. This command puts every spelling that
no spare carries yet into the storekeeper's queue (server side for now: `GET /api/v1/spares/queue`; the Spares screen that shows it comes in the next PR), where a person says which
spare each one is. It reads the database only, so it needs no file. It writes names, never a quantity or a line, and a
second run adds nothing. It prints counts only.

With the tunnel and `APP_URL` from part 2:

```bash
APP_ENV=staging DATABASE_URL="$APP_URL" pnpm spares:collect --tenant cosmos
APP_ENV=staging DATABASE_URL="$APP_URL" pnpm spares:collect --tenant cosmos --apply
```

The first line is the dry run. Run it after the stock file has been loaded if there is one: a spelling that is already
a spare's name is then recognised and not queued.
