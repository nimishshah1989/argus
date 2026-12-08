# HANDOFF

_Overwritten at the end of every session. Keep under 30 lines. Facts only._

**Updated:** 2026-12-08 · **By:** session `01KEBF29…` · **Mode (ADR 0057):** organic session · **Branch:** claude/serene-gauss-ej5koe · No demo data on the site, open screens refresh every 30 s (ADR 0067). Testing with Nimish starts now.

## State (merged to main)

- Nothing old remains (guard `tools/old-ui-left.test.ts`); kit catalogue `docs/design/v2/KIT.md`. Cards click through (ADR 0060). Tables colour themselves, "On this page" (ADR 0061). Multi-year + year picker (ADR 0063). Real names (ADR 0059). TV board fits ("+N more").
- #873 durations "40 min", BD-PM month grids coloured. #874 A1 counts live breakdowns, report charts all years (ADR 0064). #875 chart heights, full-width lone cards, long table text behind "Details" (ADR 0065).

## Staging data (2022–2025 by hand 24 Nov; never run `history-load.yml -f legacy=true`, nor plain: its coded fixture rows now clash with the real-name rows)

- 7-8 Dec, run by Nimish from his Mac (files outside the repo), snapshots `uptimo-before-tickets-20261207`, `uptimo-before-names-20261207`. The 26 Nov history batch (`9aa60229…`) carried the answer key's coded names ("Person 11"): undone and reloaded from the 7 Dec workbook with real names, same refs (batch `0f41a873…`). Two team members' short names written as their full login names (Nimish).
- 185 phone tickets of 13 Nov-7 Dec (BD-0171…BD-0510) loaded (batch `8e4ffdce…`); 4 new machines (TC-42, TC-43, TC-44, VC-58) and Bhavin's 15 cell moves added.
- Open: BD-0148/0168/0169 still open in Argus (closed in Bhavin's log); BD-0011/0023/0161/0165 in Argus but not in his log (ask Bhavin); 9 report credits from the 11 Nov ticket import still under those two short-name pending people; the emptied pending "Person NN" people remain.

## This branch (PR open, not merged)

- ADR 0067: staging built without the gallery; every `frozen:` fixture import compiled out of deployed builds (precache 119 → 86, no fixture text in `dist/`); `useScreenModel` refreshes via `keepFresh` (`data-refresh.test.ts`). Unverified: e2e suite not run here (no Docker); live staging not checked after deploy.

## Red on main (merged past on Nimish's say-so)

- `v2-fix-finder.spec.ts` looks for "Down (hrs)"; header is "Down" (stale test).
- `v2-problem-analysis.spec.ts:66`: a pasted section link lands 347 px down, expected under 200 (likely real, from #875).
- #875 `api (1/5)`: `sla-timers.test.ts` concurrent-raise failed once; #875 touched no server code; not rerun. `browser (2/5)`: install failure, tests never ran.

## Next week

- Only A1 counts live breakdowns; A2, A3, A10, Dashboard and ~10 others ignore them (list in ADR 0064). Highest priority: refreshing (ADR 0067) cannot show a raised ticket in figures that ignore it.
- Parked, unchecked, no PR: `v2/free-text-names` (names instead of `[P1]`), `v2/split-big-files` (`pnpm size`; shell.tsx still over).
- Why-why answers reach the engine with names unredacted; check whether any reaches AI.
- Floor segment tiles (ADR 0055 point 1). Click-through of staging (Nimish signs in).
- Duplicate breakdowns on staging (BD-0041/0042 vs BD-91286/91284): Nimish's call. "How each method did" may scroll inside its card; new Gujarati "Details" strings need a native check.

## Don't repeat

- "What's left" comes from the guards, never memory. Protected files only on plan/ branches; a PR's `Screens:` line holds approval ids or `none`. Reserve ADR numbers (next 0068).
