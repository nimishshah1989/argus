# HANDOFF

_Overwritten at the end of every session. Keep under 30 lines. Facts only._

**Updated:** 2026-12-13 · **By:** session `01KEBF28…` · **Mode (ADR 0057):** organic session · **Branch:** claude/project-thread-nmoaa7 · Production-readiness audit (`docs/audit/2026-12-13-production-readiness.md`) and all its fixes merged: #884 (pool crash, SIGTERM, crash logs, Caddy headers), #901 per-session rate limit, #902 request statement timeout, #903/#904 file splits, #905 slim image, #906 AI redaction test, #907 CSP.

## Audit follow-ups (13 Dec)

- Needs a `plan/` branch: split `apps/web/src/ui/v2/shell.tsx` (still over `pnpm size`); ADRs for the rate limit (#901) and request DB limits (#902), drafts in project files `audit/adr-drafts/` (renumber to 0072 and 0073; 0069-0071 are taken). Owner: the next `loop plan` session.
- Nimish: `terraform apply` for RDS `deletion_protection`; M1 single EC2 + single-AZ db.t4g.micro is his call.
- Deferred by Nimish: AI diagnosis redaction misses a bare first name (no short_name) and "-bhai"/"-ben" forms. Why-why answers and comments never reach AI (only `modules/ai/claude.ts`, diagnosis).
- #904 merged with gallery `v2-problem-analysis.spec.ts:49` red; the same test fails on main's own push runs.

## Trial check (13 Dec, thread "Verify end-to-end flows before factory trial")

- #891 `trial-journey.spec.ts`: floor report → desk close with report → sign-off → PDF → Breakdown Log row and Dashboard total + 1, through the warm job (about 23 s on an almost empty plant; the test allows 60 s). #894: CI runs every suite on each push to main (ADR 0069). #899: six specs that failed only in a full run (one spec left a breakdown open on the shared desk machine; People list paging; Action Center data; PDF text reader dropped a font whose stream ends in CR). Full local run before: 495 pass / 5 fail.
- First CI run on main (8efd239): green except gallery `v2-problem-analysis.spec.ts:49` ("On this page" jump lands too low, the item below).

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
- An app breakdown reaching the Dashboard count and Breakdown Log is now proven in E2E (#891), not yet on staging; #880's last `api (1/5)`, `api (5/5)` were cancelled by the merge, and #882 merged before its CI ran. CI does not run on push to main, so `analytics-compare.spec.ts` with `/^Down/` has not run anywhere yet (the gallery Fix Finder spec passed 4/4 locally).

## Red on main (merged past on Nimish's say-so)

- `v2-problem-analysis.spec.ts:66`: a pasted section link lands 347 px down, expected under 200 (likely real, from #875).
- #875 `api (1/5)`: `sla-timers.test.ts` concurrent-raise failed once; #875 touched no server code; not rerun. `browser (2/5)`: install failure, tests never ran.

## Next week

- Now deployed: raise and close a CNC breakdown on staging, see it in the Dashboard count and the Breakdown Log within a minute.
- Parked, unchecked, no PR: `v2/free-text-names` (names instead of `[P1]`).
- Floor segment tiles (ADR 0055 point 1). Click-through of staging (Nimish signs in).
- Duplicate breakdowns on staging (BD-0041/0042 vs BD-91286/91284): Nimish's call. "How each method did" may scroll inside its card; new Gujarati "Details" strings need a native check.

## Don't repeat

- "What's left" comes from the guards, never memory. Protected files only on plan/ branches; a PR's `Screens:` line holds approval ids or `none`. Reserve ADR numbers (next 0072).
