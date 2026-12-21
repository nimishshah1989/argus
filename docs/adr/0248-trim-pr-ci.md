# ADR 0248: Pull requests run only the CI they can affect

- **Status:** accepted (Nimish chose "trim" on 21 Dec 2026, after the repo went private and CI minutes became billed)

## Context

Since 21 Dec the repository is private. GitHub's standard runners for it have 2 cores, and every job minute counts
against the account's Actions allowance. A full pull-request run took about 158 job-minutes: browser 65, api 48,
gallery 27, loop-tests 10, the rest 8. In the first 3.5 hours after the switch, the project used about 1,900
minutes. Every merge to main already runs the whole suite again (ADR 0069).

## Decision

1. **Browser journeys on a pull request.** The Playwright suite has three projects: desktop (`chromium`), `phone`
   and `gujarati`. The phone and Gujarati projects repeat the desktop journeys on another device or language. A PR
   whose changed files all sit under `apps/web/src/screens/`, `docs/`, `changes/`, `wiki/`, `design/`, `.claude/`,
   `tools/` or root `*.md` runs only the desktop project. Any other change runs all three projects: the kit
   (`apps/web/src/ui/`), the shell, the specs, the server, a migration, a shared package, a workflow or a root config.
   `tools/changed-areas.sh` decides, and prints `browser_all`.
2. **The server suite no longer runs for `tools/` alone.** The repo guards under `tools/` are tested by `loop-tests`,
   which runs `vitest run ... tools` on every PR. `scripts/`, `packages/`, migrations and `apps/server/` still run it.
3. **Main and failures stay whole.** A push to main finds no diff and fails open, so every project and suite runs
   there after every merge. A phone-only break in a screen PR shows up on main within one run, not weeks later.
4. No scheduled full run is added. Main already runs everything after each merge, and a nightly copy would cost
   about 160 minutes a night for no new coverage.

## Consequences

- A screen-only PR drops from about 158 to about 115 job-minutes. The estimate is that the browser jobs fall from
  65 to about 40; measure it on the first run. A tools-only PR drops by the api suite's 48 minutes.
- A phone layout bug in a screen can reach main before CI catches it. The main run flags it, and the fix is the
  next PR.
- Larger runners or a public repo would cut wall time, not minutes. Making the repo public waits on the data scrub
  (ADR 0241).
