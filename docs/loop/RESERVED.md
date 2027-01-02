# Reserved numbers for the 14 Dec parallel build

Thirteen threads build at once. Each owns a block of migration numbers and a block of ADR numbers, so no two of
them can pick the same file name. Take the lowest free number of your own block, never one from another block.

Verified on `main` at `5c3868f` (14 Dec 2026): the last migration is `0016_backup_reader.sql` and the last ADR is
`0081`.

| Thread   | Work                                                      | Migrations | ADRs                            |
| -------- | --------------------------------------------------------- | ---------- | ------------------------------- |
| DeskB    | Bhaven review: Team, BD log, ticket                       | 0100–0104  | 0210–0219                       |
| DeskC    | Bhaven's 22 Dec demo notes, Desk (D1, D2, D4, D5, D7, D8) | none       | 0295–0299                       |
| T0       | Data model foundation                                     | 0017–0019  | 0082–0084                       |
| T1       | Machine page, search, menu                                | 0020–0024  | 0085–0089                       |
| T2       | Spares and the SAP file bridge                            | 0025–0029  | 0090–0094                       |
| T3       | PM workflow                                               | 0030–0034  | 0095–0099                       |
| T4       | Manpower planner                                          | 0035–0039  | 0100–0104                       |
| T5       | Voice entry and glossary                                  | 0040–0044  | 0105–0109                       |
| T6       | Day view and work flow                                    | 0045–0049  | 0110–0114                       |
| T7       | Cutover importer and demo company                         | 0050–0054  | 0115–0119                       |
| T8       | Widget catalogue and boards                               | 0055–0059  | 0120–0124                       |
| T9       | Conversation threads on work                              | 0060–0064  | 0125–0129, 0155–0156, 0160–0164 |
| Access   | Let admins set who sees what (access map)                 | 0065–0069  | 0130–0134                       |
| Setup    | Build company setup with templates                        | 0070–0074  | 0135–0139                       |
| Load     | Load real Cosmos data onto staging                        | 0075–0079  | 0140–0144                       |
| Manuals  | Machine manuals answer floor questions                    | 0085–0089  | 0165–0169                       |
| Audit    | Audit pack (ISO / IATF registers)                         | none       | 0145                            |
| Elev     | Elevate Today, Desk and Ticket                            | none       | 0147                            |
| PMcal    | PM calendar reads the planned PM dates                    | none       | 0148                            |
| Actions  | Standard action buttons and machine kinds                 | none       | 0150                            |
| Detail   | Every detail opens as a full page                         | none       | 0170–0174                       |
| Voice    | Voice note to floor report card                           | none       | 0175–0179                       |
| PMcode   | PM jobs carry the PM code                                 | none       | 0180                            |
| SOS      | The emergency button                                      | 0095–0099  | 0185–0189                       |
| Desk     | Desk per Bhaven's review (rows 73–79, 86)                 | none       | 0200–0204                       |
| Review   | Bhaven's review (all rows but the Desk)                   | none       | 0205–0209                       |
| Review2  | Bhaven's review, second block                             | 0105–0109  | 0220–0229                       |
| Layout   | Tables, top menu, desktop Desk/Chat/Floor                 | none       | 0230–0234                       |
| Ready    | Production readiness scorecard                            | none       | 0240–0244                       |
| Fuzz     | API description and fuzzing (step 12)                     | none       | 0255–0259                       |
| Secure   | Security and code quality findings                        | 0115–0119  | 0245–0249                       |
| People   | People from the on-roll list                              | none       | 0250–0254                       |
| Secure2  | Security thread, second block (0249 was used by PM dates) | none       | 0265–0269                       |
| Ready2   | Readiness scorecard, second block (code quality)          | none       | 0270–0274                       |
| T3b      | PM workflow, second block (Bhaven's 22 Dec notes)         | 0120–0124  | 0275–0279                       |
| Capacity | Machine capacity by size (specs per model)                | 0125       | 0280–0284                       |
| Report   | Report a problem or idea from the app                     | 0130       | 0285–0289                       |
| Rhythm   | One design rhythm for every page                          | none       | 0310–0314                       |
| PMa      | PM analytics and production's PM requests (PM20, PM11)    | 0135–0139  | 0315–0319                       |
| Review3  | Bhaven's review, third block (Park, quarters)             | none       | 0320–0324                       |
| Floor    | Floor Mode phones: HR live page, log, alerts, Excel       | 0150       | 0340                            |
| People   | One People page: logins and access switches (29 Dec)      | 0151–0152  | 0341–0342                       |
| Services | AMC, legal and calibration types with reminders           | 0153–0154  | 0343–0344                       |
| Uploads  | Upload or add one on every list, column matching          | 0155–0156  | 0345–0346                       |
| DeskChat | Chat tab inside the Desk (29 Dec)                         | none       | 0347                            |
| Settings | Settings explained, machine tree, Approvals (29 Dec)      | none       | 0348–0352 (0349 Approvals)      |
| Search   | One forgiving search for every box (29 Dec)               | none       | 0353                            |
| Photos   | Add machines from photos: plate reading, online lookup    | none       | 0380–0384 (all used)            |
| Photos2  | Photos on Add machine (replaces Add from photos)          | none       | 0410–0411 (0410 used)           |
| BhavenV  | Bhaven's video 30 Dec: Back names its page, log types     | none       | 0396–0399 (0396–0399 used)      |
| Leave    | Leave requests with approval steps (1 Jan)                | 0171       | 0430–0434 (0430–0431 used)      |
| Tasks    | Plant tasks not tied to machines, calendar repeat (1 Jan) | 0180–0184  | 0450–0454                       |
| DeskTabs | Desk Report and Live tabs become buttons (1 Jan 2027)     | none       | 0460                            |
| Travel   | Travel claims (local conveyance) on the Desk (1 Jan)      | 0170       | 0420–0424                       |
| FixScore | Honest Fix Finder match scores on the Desk (1 Jan 2027)   | none       | 0470–0471 (both used)           |
| CNC      | CNC program engine and program check (1 Jan 2027)         | none       | 0490–0494 (0490–0491 used)      |

The next free numbers after these blocks are migration `0090` and ADR `0151`. A thread that is not in the table
takes its numbers from there and adds its row here in the same pull request.

## Rules

1. **Gaps are fine.** `scripts/migrate.ts` keeps a ledger of file names (`schema_migration`) and applies every
   file that is not in it, so a file with a lower number that merges later still runs on staging.
2. **A migration may rely only on files with a lower number that are already on `main`.** On an empty database
   the files run in number order, so a file that needs a table from a higher-numbered file passes on staging and
   fails on a fresh install. In practice: rely on `0017` (the shared foundation), and on a lower-numbered file of your own block only once it is on `main` or sits in the same PR.
3. **Prefer no migration at all.** `0017` is meant to give every module its tables. A thread adds a migration only
   for something the foundation did not foresee, and its ADR says why the data could not live in an existing
   table (D17's rule, as amended by ADR 0082).
4. **Every new table** carries `tenant_id`, `ENABLE` and `FORCE ROW LEVEL SECURITY`, the `tenant_isolation`
   policy, the `backup_read` policy with `GRANT SELECT … TO app_backup` (see the end of `0016`), a line in
   `apps/server/src/modules/manifest.ts`, one seed row per plant in `packages/db/test/seed.sql`, and its name in
   the table list of `packages/db/test/isolation.test.ts`.
5. **Migrations, ADRs and changes to existing tests are plan-only** (`.loop.json` `protected`, loop-guard). Put
   them in a seed commit and name it in the pull request body as `Plan-base: <sha>`.
6. **Never edit a merged migration** (`pnpm migrations:immutable`). A mistake in `0017` is fixed by a new file
   from T0's block: tell the T0 thread, do not patch around it in your own block.
7. An unused number stays unused. Do not hand it to another thread.
