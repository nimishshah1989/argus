# Handoff: pull requests run only the CI they can affect (ADR 0248, 21 Dec 2026)

- `tools/changed-areas.sh` prints `browser_all`. It is false when every changed path is under `apps/web/src/screens/`,
  `docs/`, `changes/`, `wiki/`, `design/`, `.claude/`, `tools/` or is a root `*.md`. In that case the browser job passes
  `--project=chromium` and skips the phone and Gujarati projects. A push to main fails open, so everything runs there.
- `tools/*` no longer sets `server=true`, because loop-tests covers the tools tests.
- Tests: `tools/changed-areas-trim.test.ts`. The existing `changed-areas.test.ts` and `ci-gallery.test.ts` are unchanged.
- To measure: compare a screen-only PR's job-minutes with the 158 of a full run (PR 1062's head fd57728).
