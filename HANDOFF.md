# HANDOFF

_Overwritten at the end of every session. Keep under 30 lines. Facts only._

**Updated:** 2026-12-16 · **By:** project thread "Set up Uptimo DNS on GoDaddy" · **Branch:** claude/project-thread-bjogio

## Uptimo addresses live (16 Dec, 14:35Z)

- https://cosmos.uptimo.parallaxindia.com and https://demo.uptimo.parallaxindia.com serve over HTTPS (health 200). The old demo sslip.io address still works. The cosmos.3-108-95-203.sslip.io health URL in CLAUDE.md is dead (old account).
- parallaxindia.com DNS is on GoDaddy (account "Parallax India"): 4 NS records for `uptimo` point at the Route 53 zone in 067506874684.
- Done by hand, then recorded in code by this PR: Route 53 A `demo.uptimo` -> demo Elastic IP; demo `/opt/demo/.env` SITE_ADDRESS (quoted, two names; backup `.env.bak-20261216`); Caddy restarted on both servers. The next `terraform apply` in `infra/demo` replaces the demo machine (user data changed): keep `image_tag` equal to the running release.

## Staging showed the old menu (15 Dec)

- Not a deploy fault: staging served the newest main (health `commit` matched, migrations 24/24). PR 940 was the search server only; the T1 web work (seven-entry menu, one-click machine page, header search list) lived only in project file `t1/t1-web.bundle`. PR 973 lands it on main (ADR 0085, 0086), with the manpower planner kept as Team's second tab.
- Today inbox rows looked "stuck loading": an empty 90-day event strip plus `.v2-strip` styles from action-strip.css. Fixed in PR 973 (action-strip.css scoped under `.v2-strips`; domain.css hides a label-less strip).
- Staging data (read-only check 15 Dec): 196 machines, 5,886 breakdown tickets to BD-0626 (14 Dec export); PM plan is still the old 125-plan seed with 0 PM visits (435 dates not loaded, 22 old WR tickets open); spares 0. Phone tickets after 14 Dec are not synced.

## Screens going live (15 Dec)

- Nimish approved all screens in chat 15 Dec 06:20Z; S70 recorded in `design/approved.json` with his words.
- My dashboard (S70, ADR 0122) merged in PR 972. Access screen S65 in the next PR (seed `plan/access-screen-seed-2`), with access words for the new parts (pm, spares, planner, conversation...) and the elevation kit's initials disc on logins.
- Spares screens: no code survives (local branch lost); only screenshots in `/mnt/project-files/spares/`. Must be rebuilt from ADR 0090 + the server API.

## Cutover importer (14 Dec)

- `pnpm cutover:import <export.xlsx> --tenant cosmos [--apply]` (infra/STAGING.md part 4): add-only load of Bhavin's Excel export. Dry run by default; prints a reconciliation report; typed rows and phone tickets load in two batches. Code: `apps/server/src/seed/cutover-{sheets,plan,phone,load}.ts`, `tools/cutover-import.ts`. The PM importer should read the PM tabs with `readTable(grids, 'pmPlan' | 'pmReports')` from `cutover-sheets.ts`.
- Trial on the 14 Dec export against a throwaway local database seeded with the fixture Cosmos: 4 machines, 15 moves, 1,283 typed rows and 335 phone tickets loaded; the second run added nothing. Not run against staging from this thread.
- The export has 18 tabs (not 21). 349 phone rows are 335 tickets: 14 tickets have two rows and a ticket holds one report, so 14 rows are not loaded. Follow-up minutes (36 tickets) are not carried: a history ticket is a stop and a close, and the workbook has no events to hold them.
- `import:bhavin <export.json> --keep-held` (STAGING.md part 4, last section): the full phone tickets from his app after the workbook. Tickets Cosmos holds with different content are left as they are and listed (`changedSinceLoad`, `heldElsewhere`); without the flag the pull still stops on the first one. Order: snapshot, undo the workbook's phone batch, pull. This is what restores second reports and follow-up minutes.
- `pnpm cleanup:test-rows --tenant cosmos --operator <name> [--apply]` (STAGING.md part 5): switches off coded placeholder people ("Person N") nothing points at and marks import batches failed when running over 6 hours with no ticket and no import in flight; writes need `APP_ENV=staging` or `--production-confirm`; dry run by default, deletes nothing, each change in audit_log as `cleanup.*`. It does not cancel tickets (an admin does, on the Desk) and does not retire the old PM plans (the PM importer's job).
- Unverified: which of a ticket's two rows is the right one (ask Bhavin); how staging's batch `8e4ffdce` numbered its tickets (the dry run on staging answers it).
- Pull sync from his Worker: design and asks for Bhavin in `docs/plan/bhavin-pull-sync.md` (not built). Cutover day: `docs/plan/cutover-checklist.md`.
- Demo company: `pnpm demo:create` / `pnpm demo:reset` (`infra/DEMO.md`). Fixed seed: 36 machines, 19 logins, 695 closed breakdowns for as-of 2026-12-14, 36 PM plans. Refuses a database holding any other company, `APP_ENV` staging or production, and a remote host without `--allow-remote`. Where it runs is not decided. No open tickets, spare stock, PM visits or chat rows yet: extend as those threads merge.

## Audit follow-ups (13 Dec): all fixes merged (#884, #901-#907)

- Needs a `plan/` branch: split `apps/web/src/ui/v2/shell.tsx` (still over `pnpm size`); ADRs for the rate limit (#901) and request DB limits (#902), drafts in project files `audit/adr-drafts/` (renumber to 0073 and 0074; 0069-0072 are taken). Owner: the next `loop plan` session.
- Nimish: `terraform apply` for RDS `deletion_protection`; M1 single EC2 + single-AZ db.t4g.micro is his call.
- Deferred by Nimish: AI diagnosis redaction misses a bare first name (no short_name) and "-bhai"/"-ben" forms. Why-why answers and comments never reach AI (only `modules/ai/claude.ts`, diagnosis).
- #904 merged with gallery `v2-problem-analysis.spec.ts:49` red; the same test fails on main's own push runs.

## Next (ADR 0072)

- Wireframes S01, S03, S09, S10, S12 drawn in this PR and approved by Nimish (13 Dec, hashes match). S02, S17 fold into S01; S07, S08, S20 into S09.
- Tracking issue #886 lists the 8 tickets in order; seed each with `loop plan` once its wireframe is approved (engine tickets 1–2 can start after #885 merges).
- Breach rule decided: 3-month trend or 2× peers, targets later (ADR 0072 decision 6).
- Open PRs, merge in order: #885 (ADR, rules, wireframes), #887 contract (`packages/shared/src/issues-first.ts`), #888 neutral outlier/concentration tones, #889 `fixFirstBreaches` (`packages/domain/src/analytics/fix-first.ts`), #890 kit `FixFirst`. Then the screen PRs: #895 Today inbox, #897 Breakdown explorer, #900 Problem analysis, #898 Team and Machines, #896 menu (each has a plan/<slug>-seed for its test changes).
- The gallery Dashboard is the demo; the live Dashboard is a needs-now table, 17 cards and charts. Reuse `ui/v2/domain/decision-row.tsx` for the inbox row.
- Not yet checked with a maintenance head in use.
- Still open from the 13 Dec production-readiness audit (`docs/audit/2026-12-13-production-readiness.md`): RDS `deletion_protection` needs `terraform apply`; H4 (one 1000/min rate limit shared by every floor device; Nimish to give the device count); M1–M7.

## State (merged to main)

- Nothing old remains (guard `tools/old-ui-left.test.ts`); kit catalogue `docs/design/v2/KIT.md`. Cards click through (ADR 0060). Tables colour themselves, "On this page" (ADR 0061). Multi-year + year picker (ADR 0063). Real names (ADR 0059). TV board fits ("+N more").
- #873 durations "40 min", BD-PM month grids coloured. #874 A1 counts live breakdowns, report charts all years (ADR 0064). #875 chart heights, full-width lone cards, long table text behind "Details" (ADR 0065).

## Staging data (2022–2025 by hand 24 Nov; never run `history-load.yml -f legacy=true`, nor plain: its coded fixture rows now clash with the real-name rows)

- 7-8 Dec, run by Nimish from his Mac (files outside the repo), snapshots `uptimo-before-tickets-20261207`, `uptimo-before-names-20261207`. The 26 Nov history batch (`9aa60229…`) carried the answer key's coded names ("Person 11"): undone and reloaded from the 7 Dec workbook with real names, same refs (batch `0f41a873…`). Two team members' short names written as their full login names (Nimish).
- 185 phone tickets of 13 Nov-7 Dec (BD-0171…BD-0510) loaded (batch `8e4ffdce…`); 4 new machines (TC-42, TC-43, TC-44, VC-58) and Bhavin's 15 cell moves added.
- Open: BD-0148/0168/0169 still open in Argus (closed in Bhavin's log); BD-0011/0023/0161/0165 in Argus but not in his log (ask Bhavin); 9 report credits from the 11 Nov ticket import still under those two short-name pending people; the emptied pending "Person NN" people remain.

## Merged 8 Dec (#881, #880, #882), deployed to staging at bf2318c

- #881: staging built without `VITE_GALLERY`; ADR 0067, ADR 0068. #880: fixture imports compiled out of deployed builds (precache 119 → 86, no fixture text in `dist/`); Machine page refreshes with the figures; `countedLog` in every figure that read history rows (`live-breakdowns-count.test.ts`; Shift KPIs platform column stays history-only; Nimish asked whether to change it, no answer yet).
- Checked on staging (bf2318c, 8 Dec): health ok, 15/15 migrations; `/gallery?view=v2-dashboard` shows "Page not found"; service worker precaches 86 entries; none of "Arjun V", "20-Nov-2026", "Stop axis motor", "VC-67", "Person 11" in the 79 served JS files.
- The c0b8e74 deploy failed on QEMU "Illegal instruction" during `pnpm install` in `server.Dockerfile` (cross-arch build; no dependency changed); the next deploy passed. Watch for a repeat.
- Unverified: a breakdown raised and closed in the app showing in the Dashboard count and Breakdown Log (needs a signed-in user); #880's last `api (1/5)`, `api (5/5)` were cancelled by the merge, and #882 merged before its CI ran. CI does not run on push to main, so `analytics-compare.spec.ts` with `/^Down/` has not run anywhere yet (the gallery Fix Finder spec passed 4/4 locally).

## Red on main (merged past on Nimish's say-so)

- `analytics.spec.ts:335` checklist row locator can match two rows (flaky, needs `exact: true`); not fixed, Nimish only asked for Down.
- `v2-problem-analysis.spec.ts:66`: a pasted section link lands 347 px down, expected under 200 (likely real, from #875).
- #875 `api (1/5)`: `sla-timers.test.ts` concurrent-raise failed once; #875 touched no server code; not rerun. `browser (2/5)`: install failure, tests never ran.

## Next week

- Now deployed: raise and close a CNC breakdown on staging, see it in the Dashboard count and the Breakdown Log within a minute.
- Parked, unchecked, no PR: `v2/free-text-names` (names instead of `[P1]`).
- Floor segment tiles (ADR 0055 point 1). Click-through of staging (Nimish signs in).
- Duplicate breakdowns on staging (BD-0041/0042 vs BD-91286/91284): Nimish's call. "How each method did" may scroll inside its card; new Gujarati "Details" strings need a native check.

## Don't repeat

- "What's left" comes from the guards, never memory. Protected files only on plan/ branches; a PR's `Screens:` line holds approval ids or `none`. Reserve ADR numbers (next 0079; 0073-0074 are the audit ADRs; 0075 one menu and the open-only page index; 0076 name redaction; 0077 insights on question pages; 0078 five question pages).
