# ADR 0260: Dependabot opens grouped version updates once a month

- **Status:** accepted (Nimish, 21 Dec 2026: "Just make sure that it's all clean. I don't like seeing so many pending
  PRs.")

## Context

ADR 0240 turned on weekly Dependabot updates for npm, GitHub Actions and the Docker base image. On 21 Dec, its first
run opened 11 pull requests in half an hour: one per Actions bump, one per npm major, and two overlapping npm groups.
Five failed CI or changed the runtime (zod 4, web-push 4, Node 26, both npm groups) and were closed by hand. Each one
also ran the full CI suite, taking runners from the work queued to merge.

## Decision

1. Version updates run monthly, not weekly.
2. npm opens at most two PRs: one for all minor and patch bumps, one for all major bumps. GitHub Actions opens one PR
   for every bump together. The Docker base image opens at most one.
3. Security updates are unchanged. Groups apply only to version updates (`applies-to: version-updates`), so a security
   fix still opens on its own as soon as its alert appears, whatever the schedule.
4. A grouped PR that fails CI is closed with the reason. A dependency that needs code changes (for example zod 4,
   docs/decisions/D28) gets its own ticket.

## Consequences

- At most four Dependabot version-update PRs a month, instead of 11 in one week.
- A bad package in a group holds back the others in that group until it is fixed or ignored.
- Security updates depend on the repository setting "Dependabot security updates" being on (Settings, Code security).
  This file cannot turn it on.
- Reversing it is one file: set the intervals back to weekly and remove the groups.
