# HANDOFF

_Overwritten at the end of every session. Keep under 30 lines. Facts only._

**Updated:** 2026-12-30 · **By:** project thread "Check every button and link" · **Branch:** claude/project-thread-c09ow4

## This PR: a link check that presses every control, and the faults it found

- `apps/web/e2e/links/`: crawl.ts signs in as one login at one width, opens every page it can reach and presses
  every visible button, link, tab, row and select (one of each kind per page), writing where each lands and where
  Back lands. Writes never leave the browser (non-GET answered 200 `{}` in the page). report.ts reads runs together.
- Run locally: `pnpm exec tsx apps/web/e2e/links/crawl.ts --user admin --password ... --width 1440 --samples 1
  --minutes 40 --out /tmp/links/admin`; resume with `--again <dir>`; other logins `--pressed <admin dir>`.
- Nightly: tools/readiness/stack.sh step 3b, time-boxed per role, page order rotates by date (`--shuffle`).
- Fixed: Guide figure links for moved Dashboard figures (DRAWN_ON), row Open names (kit rowName, PrintedDataTable
  rowLabel), Action Center bounce label. Back faults went to the back-button thread (PR 1338, live, re-checked).
- Seed: plan/link-check-seed (guide-drawn-on.test.ts).

## Blocked

- None.

## Next

- Name mismatches listed for Nimish (tab word vs page title): Breakdown explorer/MTTR and MTBF, Planned work/PM
  calendar, Settings link words vs page headings. Not renamed (layout rule).
