# HANDOFF

_Overwritten at the end of every session. Keep under 30 lines. Facts only._

**Updated:** 2026-12-08 · **By:** session `01KEBF29…` · **Mode (ADR 0057):** organic session · **Branch:** plan/fix-stale-down-header · #880 and #881 merged 8 Dec (c0b8e74): no demo data on the deployed site (ADR 0067), every figure counts the app's own breakdowns (ADR 0068). This branch fixes the two tests still looking for "Down (hrs)". Testing with Nimish starts now.

## State (merged to main)

- Nothing old remains (guard `tools/old-ui-left.test.ts`); kit catalogue `docs/design/v2/KIT.md`. Cards click through (ADR 0060). Tables colour themselves, "On this page" (ADR 0061). Multi-year + year picker (ADR 0063). Real names (ADR 0059). TV board fits ("+N more").
- #873 durations "40 min", BD-PM month grids coloured. #874 A1 counts live breakdowns, report charts all years (ADR 0064). #875 chart heights, full-width lone cards, long table text behind "Details" (ADR 0065).

## Staging data (2022–2025 by hand 24 Nov; never run `history-load.yml -f legacy=true`, nor plain: its coded fixture rows now clash with the real-name rows)

- 7-8 Dec, run by Nimish from his Mac (files outside the repo), snapshots `uptimo-before-tickets-20261207`, `uptimo-before-names-20261207`. The 26 Nov history batch (`9aa60229…`) carried the answer key's coded names ("Person 11"): undone and reloaded from the 7 Dec workbook with real names, same refs (batch `0f41a873…`). Two team members' short names written as their full login names (Nimish).
- 185 phone tickets of 13 Nov-7 Dec (BD-0171…BD-0510) loaded (batch `8e4ffdce…`); 4 new machines (TC-42, TC-43, TC-44, VC-58) and Bhavin's 15 cell moves added.
- Open: BD-0148/0168/0169 still open in Argus (closed in Bhavin's log); BD-0011/0023/0161/0165 in Argus but not in his log (ask Bhavin); 9 report credits from the 11 Nov ticket import still under those two short-name pending people; the emptied pending "Person NN" people remain.

## Merged 8 Dec (#881 then #880; staging deploy of c0b8e74 started 17:08 UTC)

- #881: staging built without `VITE_GALLERY`; ADR 0067, ADR 0068. #880: fixture imports compiled out of deployed builds (precache 119 → 86, no fixture text in `dist/`); Machine page refreshes with the figures; `countedLog` in every figure that read history rows (`live-breakdowns-count.test.ts`; Shift KPIs platform column stays history-only, Nimish not yet asked to change it).
- Unverified: staging after deploy; #880's last `api (1/5)`, `api (5/5)` cancelled by the merge (main's own run is the check).

## Red on main (merged past on Nimish's say-so)

- `v2-fix-finder.spec.ts` and `analytics-compare.spec.ts:189` looked for "Down (hrs)"; the header is "Down" since #873. Fixed in #882 on `plan/fix-stale-down-header` (gallery spec 4/4 locally; the compare spec needs the server, CI only).
- `analytics.spec.ts:335` checklist row locator can match two rows (flaky, needs `exact: true`); not fixed, Nimish only asked for Down.
- `v2-problem-analysis.spec.ts:66`: a pasted section link lands 347 px down, expected under 200 (likely real, from #875).
- #875 `api (1/5)`: `sla-timers.test.ts` concurrent-raise failed once; #875 touched no server code; not rerun. `browser (2/5)`: install failure, tests never ran.

## Next week

- After #880 deploys: raise and close a CNC breakdown on staging, see it in the Dashboard count and the Breakdown Log within a minute.
- Parked, unchecked, no PR: `v2/free-text-names` (names instead of `[P1]`), `v2/split-big-files` (`pnpm size`; shell.tsx still over).
- Why-why answers reach the engine with names unredacted; check whether any reaches AI.
- Floor segment tiles (ADR 0055 point 1). Click-through of staging (Nimish signs in).
- Duplicate breakdowns on staging (BD-0041/0042 vs BD-91286/91284): Nimish's call. "How each method did" may scroll inside its card; new Gujarati "Details" strings need a native check.

## Don't repeat

- "What's left" comes from the guards, never memory. Protected files only on plan/ branches; a PR's `Screens:` line holds approval ids or `none`. Reserve ADR numbers (next 0069).
