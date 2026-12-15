# The demo company

An invented plant, "Demo Precision Works" (tenant `demo`), for showing Argus to a prospect. No row, name or text in it is
copied from a customer. Its statistical shape (fault mix, how long repairs take, weekday and season rhythm, how much a few machines
dominate) is taken from a real plant's aggregates in `apps/server/src/seed/demo-shape.json`: shares and quantiles only,
no row, name or free text (the plant's short maintenance category codes, such as E and M, are shared industry labels). Re-derive with `node tools/demo-shape-extract.mjs`. Code: `apps/server/src/seed/demo-{data,breakdowns,load}.ts`, command `tools/demo-company.ts`.

## The one rule

**The demo company lives in a database of its own.** It is never created beside a real plant (Nimish, 14 Dec 2026:
staging becomes production). The command enforces it three ways:

- it refuses a database that holds any other company, and changes nothing;
- it refuses `APP_ENV=staging` and `APP_ENV=production`;
- it refuses a database that is not on this machine unless `--allow-remote` is passed.

## Commands

```bash
MIGRATION_DATABASE_URL=<owner login> DATABASE_URL=<app login> DEMO_PASSWORD=<12+ characters> pnpm demo:create
MIGRATION_DATABASE_URL=<owner login> DATABASE_URL=<app login> DEMO_PASSWORD=<12+ characters> pnpm demo:reset
```

- `demo:create` builds the company in an empty, migrated database. If it already exists it stops and changes nothing.
- `demo:reset` deletes the demo company and builds it again. Run it before every demo: anything typed during the last
  one is gone, and the twelve months end yesterday again.
- `--as-of YYYY-MM-DD` builds it for another day. The same day always gives exactly the same company.

## What is in it

| What       | How many                                                                                                                     |
| ---------- | ---------------------------------------------------------------------------------------------------------------------------- |
| Machines   | 36: 26 CNC, 4 conventional, 2 washing, 3 compressors, 1 generator, in four cells and a utility yard                          |
| People     | 19 logins: maintenance head, 2 supervisors, 7 technicians, 6 operators, plant head, admin, live board                        |
| Breakdowns | about 530 closed tickets over twelve months, each with problem, action, response and repair time; a spare where one was used |
| PM plans   | 36, one per machine; a few are due and a few are late on any day                                                             |
| Roster     | two shifts, each maintenance person on one                                                                                   |

The logins are the first names in lower case (`tarak` is the maintenance head, `admin` the administrator, `board` the
live board), all with `DEMO_PASSWORD`. A few machines break down far more than the rest, and breakdowns fall over the
year, so the worst-machine and trend screens have something to say.

## What it does not have yet

- **No open tickets.** History loads as closed tickets. Raise two or three live during the demo; that is the better
  demo anyway.
- **Every breakdown closes at the same two times of day** (two hours into its shift), like any imported history. A
  time-of-day chart will look flat.
- **Spare names, no spare costs or stock.** The spares screens from the spares thread need their own demo rows.
- **No PM visit history, no chat, no saved boards.** Add each when its thread merges, then re-run the test.

## Where it runs

On a demo server of its own, **never staging** (staging becomes production). Terraform in `infra/demo/`, its own state
file (`demo/terraform.tfstate`), its own network and its own database (a container on the machine; no RDS). One
`t4g.small` in ap-south-1, account 118167167649. It pulls the same release images as staging from the registry and
runs the one release named in `image_tag`.

- **Address:** `https://demo.<elastic ip with dashes>.sslip.io` (the `demo.` label picks the demo company). Printed by
  `terraform output demo_url`.
- **Nightly reset:** a systemd timer rebuilds the company at 21:00 UTC (02:30 India) and two minutes after every boot.
  Whatever was typed during a demo is gone by morning, and the twelve months end yesterday again.
- **Reset now (before a demo):** through SSM Session Manager on the instance, `sudo /opt/demo/reset.sh` (about 2 minutes).
- **Move to a newer release:** `sudo /opt/demo/update.sh <commit sha>`. Pinned on purpose: a broken build on main must
  not break tomorrow's demo.
- **Logins:** `aws ssm get-parameter --with-decryption --name /argus-demo/demo-password --query Parameter.Value --output text`
  (AWS_PROFILE=argus). One password for every login; names in `docs/DEMO-SCRIPT.md`.
- **Cost:** roughly 20 US dollars a month (approximate, check the AWS calculator): instance about 13 to 15, 20 GB disk
  about 2, public IPv4 address about 4. Stop the instance between campaigns to pay only for disk and address.
- **Not verified yet:** `infra/demo/` has been formatted but not planned or applied (no AWS access from the build
  sandbox). The first `terraform plan` and the first boot are the real test.
- **Not set:** voice entry (Sarvam key), AI features (Anthropic key) and push notifications have no keys on the demo.
  Add them to `reset.sh`'s `app.env` block if the demo needs them.
