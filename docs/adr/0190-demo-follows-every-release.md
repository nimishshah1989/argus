# 0190 — The demo follows every release

Date: 16 Dec 2026 · Thread "Keep demo in sync with Cosmos". Nimish, 16 Dec 21:10Z: "whatever you do to prod, it should
happen in demo — I thought that would always be the case".

## Decision

1. **Every main deploy moves the demo too.** `deploy.yml` has a `demo` job that runs after the Cosmos job succeeds. It
   sends the same release (image tag = commit) to the demo machine (`argus-demo`) through SSM, ships the demo's own
   scripts from `infra/demo/instance/`, runs `update.sh <tag>` (which rebuilds the invented demo company), then checks
   that `https://demo.uptimo.parallaxindia.com/api/v1/health` reports that commit. A red demo job means the demo is not
   on the release Cosmos runs.
2. **Data never crosses.** Only the image tag moves. The demo keeps its own machine, its own database container and its
   own passwords; the demo company stays invented (ADR on the demo company, `infra/DEMO.md`). The deploy role gets
   `ssm:SendCommand` on the demo machine only (`infra/demo`, policy `argus-demo-release`).
3. **A Cosmos failure stops the demo too.** The demo never runs a release Cosmos did not take.
4. **Rollback stays Cosmos-only.** A `rollback` dispatch does not touch the demo; to move the demo back, dispatch
   `deploy` with the older tag, or run `update.sh <tag>` on the machine.

## Why

The demo was pinned on purpose ("a broken build on main must not break tomorrow's demo"), and so it drifted: on
16 Dec it still showed the old sign-in screen and no red button, hours after both were live on Cosmos. Nimish wants the
two the same, always. Point 3 keeps most of the old protection: a release that fails its Cosmos checks never reaches the
demo.

## Supersedes

The "pinned on purpose" line in `infra/DEMO.md`.
