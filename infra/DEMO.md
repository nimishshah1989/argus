# The demo company

An invented plant, "Demo Precision Works" (tenant `demo`), for showing Argus to a prospect. Nothing in it comes from
a customer. Code: `apps/server/src/seed/demo-{data,breakdowns,load}.ts`, command `tools/demo-company.ts`.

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
| Breakdowns | about 700 closed tickets over twelve months, each with problem, action, response and repair time; a spare where one was used |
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

Not decided. There is no second environment today. For a demo this week the smallest safe choice is a laptop: a local
Postgres, `pnpm migrate`, `pnpm demo:create`, and the app run locally. A hosted demo needs a second database and
server, which is a cost and a decision for Nimish.
