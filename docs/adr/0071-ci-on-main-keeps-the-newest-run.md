# 0071 — CI on main keeps only the newest run

Date: 13 Dec 2026 · Decided by: Nimish (through the project thread, 13 Dec: "make CI on main keep only the newest run"). This changes point 2 of ADR 0069.

## Context

- ADR 0069 made `ci.yml` run on every push to main and never cancel a main run. On the first day, four threads merged within an hour. Main's runs queued behind each other, and the PR runs queued behind those, so every verdict came later.

## Decision

1. One concurrency group per branch (`ci-${{ github.ref }}-head`), with `cancel-in-progress: true` for pull requests and for main alike. A newer push to main cancels the older main run, queued or running.
2. A manual re-run (`run_attempt > 1`) joins a group of its own (`ci-<ref>-<run_id>`). Re-running an older commit never cancels the current run, and is never cancelled by it.
3. The rest of ADR 0069 stands. Every suite runs on main, the PR-only steps stay PR-only, and deploy does not wait.

## Consequences

- The newest commit on main always gets a full verdict, and it contains every commit merged before it. A red result can sit on any merge since the last green run. Find it with the PRs' own runs, or by re-running CI on a chosen commit.
- A cancelled main run shows as "cancelled", not red or green. Read the newest one.
