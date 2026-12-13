# 0069 — CI runs on every push to main

Date: 13 Dec 2026 · Decided by: Nimish ("start all independent works", 13 Dec, on the factory-trial check that asked for CI to run on main).

## Context

- `ci.yml` ran only on ready pull requests. Draft PRs ran nothing, a merge cancelled a PR's own run, and two merges close together were never tested together. Main had no run of its own.
- The 8 Dec handoff lists merges that went in with cancelled shards (#880's `api (1/5)` and `api (5/5)`, #882 before its CI ran). On 13 Dec a full local run found three specs that fail only when the whole suite runs. Main's real state was something nobody had checked.
- The factory trial is about to run on staging, which deploys every merge to main.

## Decision

1. `ci.yml` also runs on `push` to `main`. On a push the diff against `origin/main` is empty, so the `changes` gate fails open and every suite runs: static, api, browser, gallery, gallery-prod, secrets.
2. Concurrency: a newer push to a PR still cancels its older run. Runs on main are grouped by commit and never cancelled, so every merged commit gets its own verdict.
3. The PR-only steps (`changelog:check`, `migrations:immutable`, the PR-body gate) stay PR-only, as they already were.

## Consequences

- A red run on main is visible on the commit and in the Actions list. It should be fixed before the next merge, not merged past.
- It costs about one full CI run per merge, in Actions minutes (roughly what one PR run costs, about 20 job-minutes per shard group; not measured here).
- `deploy.yml` is unchanged and does not wait for this run. Making the deploy wait for a green main is a separate choice, and Nimish has not made it.
