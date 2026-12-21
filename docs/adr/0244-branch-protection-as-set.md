# ADR 0244: Branch protection on main requires ci-ok only, with no bypass

- **Status:** accepted (21 Dec 2026, Nimish; amends ADR 0242's list of required checks)

## Context

ADR 0242 proposed requiring four checks on `main`: `ci-ok`, `loop-guard`, `loop-tests` and `pr-meta`. Nimish set the
rule on 21 Dec. He worried the three loop checks would block threads' work, and chose `ci-ok` alone. At the time, every
open thread PR and the last 12 merged ones had passed all four checks.

## Decision

As set on 21 Dec, and confirmed through GitHub's API:

- a pull request is required, with 0 approvals;
- `ci-ok` is the only required check, with no up-to-date requirement;
- the rule applies to admins too ("Do not allow bypassing"). Threads merge with Nimish's admin login, so this is what
  makes the rule bind them;
- force pushes and deletion of `main` are blocked.

`loop-guard`, `loop-tests` and `pr-meta` still run on every PR. They are not required, so the coordinator checks them
before merging.

## Consequences

- A red `loop-guard`, `loop-tests` or `pr-meta` does not stop a merge by itself.
- A history rewrite of `main` needs the rule switched off for its duration. The scrub of 21 Dec ran before the rule
  existed.
- While the repository is private on a free account, GitHub does not enforce this rule (ADR 0241's interim note).
