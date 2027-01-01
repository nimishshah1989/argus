# 0461 — Cosmos releases while the demo is down

- Status: accepted
- Date: 1 Jan 2027
- Decided by: Nimish (card "Release to Cosmos while the demo is down?", chose "Cosmos first, demo later", 10:51 UTC)

## Context

`deploy.yml` releases the demo (Argus Staging) first and lets Cosmos and every paying company (Argus Prod) deploy only
after the demo reports the new commit (ADR 0333). On 1 Jan 2027 AWS blocked the Argus Staging account: the demo
machine was stopped for a resize and AWS refused to start it again. With the demo job failing, no release could
reach Cosmos, although Cosmos itself was healthy and tested features were waiting.

## Decision

A repository variable `DEMO_DOWN`:

- `true`: the build skips the Argus Staging sign-in and pushes images to the Argus Prod registry only; the demo job is
  skipped; the prod job runs when the build succeeded and the demo job was skipped.
- unset or `false`: unchanged. The demo goes first and Cosmos waits for it.

Prod never took anything from the staging registry (`infra/instance/deploy.sh` pulls from its own account), so only
the build's push and the job gate change.

## While it is on

- Each release is walked on a local copy against the exact commit before the merge, since the demo no longer tries it
  first; Cosmos is checked by looking only, straight after.
- The release replaces the app's containers only. The Cosmos server itself is never stopped, resized or replaced: the
  Prod account is as new as Staging and might refuse to start it again.
- A list of the releases the demo missed is kept, and the demo catches up once it is back.

## Turning it off

Set `DEMO_DOWN` to `false` when the demo answers again. The next release pushes its images to Argus Staging and moves
the demo first, as before; to catch up at once, run the workflow by hand on main's commit (this also re-runs the same
tag on Cosmos, which changes nothing there).
