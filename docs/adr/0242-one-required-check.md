# ADR 0242: One always-running CI job is the required check for main

- **Status:** accepted (21 Dec 2026, readiness step 7; branch protection on `main` is Nimish's setting)

## Context

`main` had no branch protection. Requiring each CI job by name does not work: `api`, `browser`, `gallery` and
`gallery-prod` skip on PRs that cannot reach them, and a skipped matrix job reports under an unexpanded name
(`api (${{ matrix.shard }}/5)`) that branch protection waits on forever. Requiring only the always-running jobs left the
server and browser tests unenforced.

## Decision

`ci.yml` gains `ci-ok`, which always runs, needs every other CI job, and fails if any of them failed or was cancelled
(skipped is fine). Branch protection requires `ci-ok`, `loop-guard`, `loop-tests` and `pr-meta` (the other workflows),
with 0 approvals (threads merge their own green PRs), no up-to-date requirement, and force pushes and deletion blocked.

## Consequences

- A new CI job must be added to `ci-ok`'s `needs` list, or it is not enforced.
- The history rewrite (readiness step 3) needs force pushes allowed on `main` for its duration.
